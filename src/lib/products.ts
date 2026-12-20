import { getSupabase } from "@/lib/supabase/client";
import type { Product, ProductUnit } from "@/lib/types";
import { CATEGORY_BY_ID, guessCategory, isCategoryId, type StoreCategoryId } from "@/lib/categories";

/** De 14 allergenene som må merkes i Norge/EU. */
export const ALLERGENS = [
  "gluten",
  "skalldyr",
  "egg",
  "fisk",
  "peanøtter",
  "soya",
  "melk",
  "nøtter",
  "selleri",
  "sennep",
  "sesam",
  "sulfitt",
  "lupin",
  "bløtdyr",
] as const;

export const UNITS: ProductUnit[] = ["g", "kg", "ml", "cl", "dl", "l", "stk"];

/** Produkt fra et eksternt register (f.eks. Kassalapp) som ennå ikke er lagret hos oss. */
export type ExternalProduct = Omit<Product, "id" | "created_by" | "created_at" | "updated_at" | "kind" | "staple_default" | "generic_id"> & { price?: number | null; store?: string | null };

export function formatSize(p: Pick<Product, "amount" | "unit">) {
  if (!p.amount || !p.unit) return null;
  return `${String(p.amount).replace(".", ",")} ${p.unit}`;
}

/** Navnet som vises i lister: merke + navn, uten å gjenta merket. */
export function productLabel(p: Pick<Product, "name" | "brand">) {
  if (!p.brand || p.name.toLowerCase().includes(p.brand.toLowerCase())) return p.name;
  return `${p.brand} ${p.name}`;
}

/** Merke og pakningsstørrelse. Generelle varer har ingen størrelse (den står i mengden på linjen). */
export function productSubtitle(p: Pick<Product, "brand" | "vendor" | "amount" | "unit"> & { kind?: Product["kind"] }) {
  return [p.brand || p.vendor, p.kind === "generic" ? null : formatSize(p)].filter(Boolean).join(" · ");
}

/** Søk i vårt eget produktregister. Alle ord må finnes i navn eller merke. */
export async function searchProducts(q: string, limit = 8): Promise<Product[]> {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 4);
  if (!words.length) return [];
  let query = getSupabase().from("products").select("*");
  for (const w of words) {
    const safe = w.replace(/[%_,().]/g, "");
    if (safe) query = query.or(`name.ilike.%${safe}%,brand.ilike.%${safe}%`);
  }
  // Generelle varer (uten merke) først, så merkevarer
  const { data } = await query.order("kind", { ascending: false }).order("name").limit(limit);
  return (data as Product[]) ?? [];
}

type ExternalResult = { products: ExternalProduct[]; enabled: boolean; error?: string };
const externalCache = new Map<string, ExternalResult>();

/**
 * Søk i Kassalapp via vår egen server (nøkkelen ligger bare der). Tom liste hvis ikke satt opp.
 * Vellykkede svar huskes i nettleseren, så samme søk ikke bruker av kvoten (60 kall i minuttet).
 */
export async function searchExternalProducts(q: string, signal?: AbortSignal): Promise<ExternalResult> {
  const k = q.trim().toLowerCase().replace(/\s+/g, " ");
  if (k.length < 3) return { products: [], enabled: true };
  const hit = externalCache.get(k);
  if (hit) return hit;
  const res = await fetchExternal(k, signal);
  if (!res.error) externalCache.set(k, res);
  return res;
}

async function fetchExternal(
  q: string,
  signal?: AbortSignal,
): Promise<{ products: ExternalProduct[]; enabled: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/products/search?q=${encodeURIComponent(q)}`, { signal });
    if (!res.ok) return { products: [], enabled: true, error: `Butikksøket feilet (${res.status})` };
    const json = (await res.json()) as { products?: ExternalProduct[]; enabled?: boolean; error?: string };
    return { products: json.products ?? [], enabled: !!json.enabled, error: json.error };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return { products: [], enabled: true };
    return { products: [], enabled: true, error: "Butikksøket svarer ikke" };
  }
}

/** Lagrer et eksternt produkt i registeret, eller gjenbruker det som allerede finnes med samme EAN. */
export async function saveExternalProduct(
  p: ExternalProduct,
  genericId: string | null = null,
): Promise<Product | { error: string }> {
  const supabase = getSupabase();
  if (p.ean) {
    const { data } = await supabase.from("products").select("*").eq("ean", p.ean).maybeSingle();
    if (data) {
      const found = data as Product;
      // Koble til den generelle varen hvis den ikke er koblet (lov for den som la den inn og app-admin)
      if (genericId && !found.generic_id) {
        const { data: upd } = await supabase.from("products").update({ generic_id: genericId }).eq("id", found.id).select("*").maybeSingle();
        if (upd) return upd as Product;
      }
      return found;
    }
  }
  const { price: _price, store: _store, ...rest } = p;
  void _price;
  void _store;
  const row = { ...rest, kind: "branded", generic_id: genericId };
  const { data, error } = await supabase.from("products").insert(row).select("*").single();
  if (error) {
    // Noen andre kan ha lagret samme EAN i mellomtiden.
    if (p.ean) {
      const { data: again } = await supabase.from("products").select("*").eq("ean", p.ean).maybeSingle();
      if (again) return again as Product;
    }
    return { error: error.message };
  }
  return data as Product;
}

/** Butikkategori for en vare: produktets kategori hvis den finnes, ellers gjettet ut fra navnet. */
export function itemCategory(name: string, product?: Pick<Product, "category"> | null): StoreCategoryId {
  return guessCategory(name, product?.category);
}

export function categoryLabel(category: string | null | undefined) {
  return isCategoryId(category) ? CATEGORY_BY_ID[category].label : category || null;
}

/** Søk bare blant generelle varer (brukes når en merkevare kobles til en generell vare). */
export async function searchGenericProducts(q: string, limit = 6): Promise<Product[]> {
  const safe = q.trim().replace(/[%_,().]/g, "");
  if (safe.length < 2) return [];
  const { data } = await getSupabase()
    .from("products")
    .select("*")
    .eq("kind", "generic")
    .ilike("name", `%${safe}%`)
    .order("name")
    .limit(limit);
  return (data as Product[]) ?? [];
}

/** Merkevarer som er koblet til en generell vare. */
export async function loadVariants(genericId: string): Promise<Product[]> {
  const { data } = await getSupabase()
    .from("products")
    .select("*")
    .eq("generic_id", genericId)
    .order("brand")
    .order("name");
  return (data as Product[]) ?? [];
}

/** Dagens pris fra Kassalapp (billigste butikk). Lagres aldri i databasen. */
export type LivePrice = {
  price: number;
  unitPrice: number | null;
  unitPriceUnit: string | null;
  store: string | null;
};

const priceCache = new Map<string, { at: number; price: LivePrice | null }>();

/** Henter dagens priser for EAN-ene (huskes i nettleseren i 30 minutter). */
export async function fetchLivePrices(eans: string[]): Promise<{ prices: Record<string, LivePrice>; error?: string }> {
  const prices: Record<string, LivePrice> = {};
  const want: string[] = [];
  for (const e of new Set(eans.filter(Boolean))) {
    const hit = priceCache.get(e);
    if (hit && Date.now() - hit.at < 30 * 60 * 1000) {
      if (hit.price) prices[e] = hit.price;
    } else want.push(e);
  }
  if (!want.length) return { prices };
  try {
    const res = await fetch("/api/products/prices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eans: want }),
    });
    const json = (await res.json()) as { prices?: Record<string, LivePrice>; error?: string };
    if (!json.error) for (const e of want) priceCache.set(e, { at: Date.now(), price: json.prices?.[e] ?? null });
    return { prices: { ...prices, ...(json.prices ?? {}) }, error: json.error };
  } catch {
    return { prices, error: "Prisene svarer ikke" };
  }
}

export function formatKr(n: number) {
  return `${n.toFixed(2).replace(".", ",")} kr`;
}

/** «21,90 kr · 12,51 kr/l · Kiwi» */
export function priceText(p: LivePrice) {
  return [formatKr(p.price), p.unitPrice ? `${formatKr(p.unitPrice)}/${p.unitPriceUnit ?? "enhet"}` : null, p.store]
    .filter(Boolean)
    .join(" · ");
}
