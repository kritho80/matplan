import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExternalProduct, LivePrice } from "@/lib/products";
import type { Product } from "@/lib/types";
import { fetchPrices, getKey, searchKassal } from "@/lib/server/kassalapp";

/**
 * Billigste merkevare (per kg/l/stk i dag) for generelle varer familien ikke har valgt merke for.
 * Kandidater: merkevarer som er koblet til den generelle varen, ellers treff i Kassalapp som har
 * navnet i seg. Prisene hentes live og lagres ikke. En vinner fra Kassalapp lagres som produkt
 * koblet til den generelle varen, så den blir en kandidat neste gang.
 */
export async function cheapestVariants(db: SupabaseClient, productIds: string[]): Promise<Record<string, Product>> {
  const ids = [...new Set(productIds)].filter(Boolean);
  if (!ids.length || !getKey()) return {};
  const { data: gens } = await db.from("products").select("*").in("id", ids).eq("kind", "generic");
  const generics = (gens as Product[]) ?? [];
  if (!generics.length) return {};

  const { data: vars } = await db
    .from("products")
    .select("*")
    .in("generic_id", generics.map((g) => g.id))
    .not("ean", "is", null);
  const linked = new Map<string, Product[]>();
  for (const v of (vars as Product[]) ?? []) linked.set(v.generic_id!, [...(linked.get(v.generic_id!) ?? []), v]);

  // Kandidater per generell vare: { ean, product (hvis lagret), external (hvis fra søk) }
  type Cand = { ean: string; product?: Product; external?: ExternalProduct };
  const cands = new Map<string, Cand[]>();
  for (const g of generics) {
    const own = linked.get(g.id) ?? [];
    if (own.length) {
      cands.set(g.id, own.map((p) => ({ ean: p.ean!, product: p })));
      continue;
    }
    try {
      const hits = (await searchKassal(g.name.toLowerCase())).filter((h) => h.ean && matchesGeneric(g, h));
      cands.set(g.id, hits.map((h) => ({ ean: h.ean!, external: h })));
    } catch {
      // Grensen nådd eller Kassalapp svarer ikke: behold den generelle varen
    }
  }

  const eans = [...new Set([...cands.values()].flat().map((c) => c.ean))];
  if (!eans.length) return {};
  const prices: Record<string, LivePrice> = {};
  try {
    for (let i = 0; i < eans.length; i += 100) Object.assign(prices, await fetchPrices(eans.slice(i, i + 100)));
  } catch {
    return {};
  }

  const out: Record<string, Product> = {};
  for (const g of generics) {
    const best = (cands.get(g.id) ?? [])
      .filter((c) => prices[c.ean])
      .sort((a, b) => cmp(prices[a.ean]) - cmp(prices[b.ean]))[0];
    if (!best) continue;
    const product = best.product ?? (await saveLinked(db, best.external!, g.id));
    if (product) out[g.id] = product;
  }
  return out;
}

const cmp = (p: LivePrice) => p.unitPrice ?? p.price;

/**
 * Er butikktreffet samme vare som den generelle? Alle ordene må stå i navnet (ikke midt inni et ord)
 * og ikke bare som smak («Grønn te m/sitron» er ikke sitron), og butikkategorien må stemme.
 */
export function matchesGeneric(g: Pick<Product, "name" | "unit" | "category">, h: Pick<ExternalProduct, "name" | "unit" | "category">) {
  const name = ` ${h.name.toLowerCase()} `;
  const words = g.name.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const ok = words.every((w) => {
    // Eget ord, begynnelsen av et ord («sitroner») eller slutten av et sammensatt ord («gulost»).
    for (let i = name.indexOf(w); i >= 0; i = name.indexOf(w, i + 1)) {
      const starts = /[\s,.(/-]/.test(name[i - 1]);
      const ends = /[\s,.)\d-]/.test(name[i + w.length]);
      if ((starts || ends) && !FLAVOR.test(name.slice(0, starts ? i : name.lastIndexOf(" ", i) + 1))) return true;
    }
    return false;
  });
  if (!ok) return false;
  if (g.category && h.category && h.category !== "annet" && g.category !== h.category) return false;
  return sameUnitFamily(g, h);
}

// «m/sitron», «med jordbær», «smak av vanilje»: smak, ikke selve varen.
const FLAVOR = /(m\/|\bmed\s+|smak\s+(av\s+)?)$/;

const FAMILY: Record<string, string> = { g: "w", kg: "w", ml: "v", cl: "v", dl: "v", l: "v", stk: "n" };
/** Ikke bytt «Lettmelk» (liter) mot noe som selges i gram. */
function sameUnitFamily(g: Pick<Product, "unit">, h: Pick<ExternalProduct, "unit">) {
  if (!g.unit || !h.unit) return true;
  return FAMILY[g.unit] === FAMILY[h.unit];
}

async function saveLinked(db: SupabaseClient, p: ExternalProduct, genericId: string): Promise<Product | null> {
  if (p.ean) {
    const { data } = await db.from("products").select("*").eq("ean", p.ean).maybeSingle();
    if (data) {
      const found = data as Product;
      if (found.generic_id === genericId) return found;
      if (found.generic_id) return null; // koblet til en annen generell vare
      // Koble den til (lov for den som la den inn og app-admin). Uten kobling blir uken «ute av synk».
      const { data: upd } = await db.from("products").update({ generic_id: genericId }).eq("id", found.id).select("*").maybeSingle();
      return (upd as Product) ?? null;
    }
  }
  const { price: _price, store: _store, ...rest } = p;
  void _price;
  void _store;
  const { data } = await db.from("products").insert({ ...rest, kind: "branded", generic_id: genericId }).select("*").maybeSingle();
  return (data as Product) ?? null;
}
