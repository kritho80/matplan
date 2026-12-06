import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import type { ExternalProduct } from "@/lib/products";
import type { ProductUnit } from "@/lib/types";
import { guessCategory } from "@/lib/categories";

/**
 * Søker i Kassalapp (kassal.app) og returnerer produkter i vårt format.
 * Nøkkelen KASSALAPP_API_KEY ligger bare på serveren. Uten nøkkel svarer vi med en tom liste.
 */
/** Kassalapp tillater 60 kall i minuttet. Vi holder oss godt under, per serverinstans. */
const LIMIT_PER_MINUTE = 50;
const recentCalls: number[] = [];
let blockedUntil = 0;

function takeSlot() {
  const now = Date.now();
  if (now < blockedUntil) return false;
  while (recentCalls.length && now - recentCalls[0] > 60_000) recentCalls.shift();
  if (recentCalls.length >= LIMIT_PER_MINUTE) return false;
  recentCalls.push(now);
  return true;
}

class KassalError extends Error {
  constructor(
    public status: number,
    public retryAfter?: number,
  ) {
    super(`Kassalapp ${status}`);
  }
}

function getKey() {
  // Tål mellomrom, anførselstegn og «Bearer » limt inn sammen med nøkkelen.
  return process.env.KASSALAPP_API_KEY?.trim().replace(/^Bearer\s+/i, "").replace(/^["']|["']$/g, "");
}

/**
 * Søker i Kassalapp (kassal.app) og returnerer produkter i vårt format.
 * Nøkkelen KASSALAPP_API_KEY ligger bare på serveren. Uten nøkkel svarer vi med en tom liste.
 * Vellykkede svar mellomlagres et døgn per søkeord, så samme søk ikke bruker av kvoten igjen.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const key = getKey();
  if (!key || q.length < 3) return NextResponse.json({ products: [], enabled: !!key });

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });

  try {
    const products = await searchKassal(q);
    return NextResponse.json({ products, enabled: true });
  } catch (e) {
    if (e instanceof KassalError) {
      if (e.status === 429) {
        blockedUntil = Date.now() + (e.retryAfter ?? 60) * 1000;
        return NextResponse.json({ products: [], enabled: true, error: "Butikksøket har nådd grensen sin. Prøv igjen om et minutt." });
      }
      if (e.status === 0) return NextResponse.json({ products: [], enabled: true, error: "Butikksøket er opptatt. Prøv igjen om litt." });
      return NextResponse.json({ products: [], enabled: true, error: `Kassalapp svarte ${e.status}` });
    }
    console.error("[kassalapp] ingen svar", e);
    return NextResponse.json({ products: [], enabled: true, error: "Kassalapp svarer ikke" });
  }
}

// Mellomlager per serverinstans. Bare vellykkede svar lagres, så feil (f.eks. 401/429) prøves på nytt.
// Ikke "use cache": feil som kastes derfra pakkes inn og mister status-koden.
const CACHE_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; products: ExternalProduct[] }>();

async function searchKassal(q: string): Promise<ExternalProduct[]> {
  const hit = cache.get(q);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.products;
  const products = await fetchKassal(q);
  if (cache.size > 1000) cache.delete(cache.keys().next().value!);
  cache.set(q, { at: Date.now(), products });
  return products;
}

async function fetchKassal(q: string): Promise<ExternalProduct[]> {
  if (!takeSlot()) throw new KassalError(0);
  const isEan = /^\d{8,14}$/.test(q);
  const url = isEan
    ? `https://kassal.app/api/v1/products/ean/${q}`
    : `https://kassal.app/api/v1/products?search=${encodeURIComponent(q)}&size=20&unique=1`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${getKey()}`, Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[kassalapp] ${res.status} for «${q}»: ${body.slice(0, 300)}`);
    throw new KassalError(res.status, Number(res.headers.get("retry-after")) || undefined);
  }
  const json = await res.json();
  const raw: KassalProduct[] = isEan ? (json?.data?.products ?? []) : (json?.data ?? []);
  console.log(`[kassalapp] «${q}»: ${raw.length} treff`);
  const seen = new Set<string>();
  const products: ExternalProduct[] = [];
  for (const p of raw) {
    const mapped = mapProduct(p);
    if (!mapped) continue;
    const k = mapped.ean ?? mapped.name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    products.push(mapped);
  }
  return products.slice(0, 10);
}

type KassalProduct = {
  id?: number;
  name?: string;
  brand?: string | null;
  vendor?: string | null;
  ean?: string | null;
  image?: string | null;
  description?: string | null;
  ingredients?: string | null;
  weight?: number | null;
  weight_unit?: string | null;
  current_price?: number | null;
  store?: { name?: string } | null;
  category?: { name?: string; depth?: number }[] | null;
  allergens?: { code?: string; display_name?: string; contains?: string }[] | null;
};

const UNIT_MAP: Record<string, ProductUnit> = { g: "g", kg: "kg", ml: "ml", cl: "cl", dl: "dl", l: "l", stk: "stk", pcs: "stk" };

function mapProduct(p: KassalProduct): ExternalProduct | null {
  if (!p.name) return null;
  const allergens = (p.allergens ?? []).filter((a) => a.contains === "YES").map((a) => (a.display_name ?? a.code ?? "").toLowerCase()).filter(Boolean);
  const mayContain = (p.allergens ?? [])
    .filter((a) => a.contains === "CAN_CONTAIN")
    .map((a) => (a.display_name ?? a.code ?? "").toLowerCase())
    .filter(Boolean);
  const cats = [...(p.category ?? [])].sort((a, b) => (b.depth ?? 0) - (a.depth ?? 0));
  const unit = p.weight_unit ? (UNIT_MAP[p.weight_unit.toLowerCase()] ?? null) : null;
  return {
    name: p.name.trim(),
    brand: p.brand ?? null,
    vendor: p.vendor ?? null,
    amount: p.weight && unit ? p.weight : null,
    unit: p.weight && unit ? unit : null,
    // Butikkens kategorinavn (alle nivåer) + produktnavn → vår butikkategori
    category: guessCategory(p.name, cats.map((c) => c.name).filter(Boolean).join(" ")),
    image_url: p.image ?? null,
    ean: p.ean ?? null,
    allergens,
    may_contain: mayContain,
    ingredients: p.ingredients ?? null,
    description: p.description ?? null,
    source: "kassalapp",
    external_id: p.id != null ? String(p.id) : null,
    price: p.current_price ?? null,
    store: p.store?.name ?? null,
  };
}
