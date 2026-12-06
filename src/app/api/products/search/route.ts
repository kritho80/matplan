import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import type { ExternalProduct } from "@/lib/products";
import type { ProductUnit } from "@/lib/types";

/**
 * Søker i Kassalapp (kassal.app) og returnerer produkter i vårt format.
 * Nøkkelen KASSALAPP_API_KEY ligger bare på serveren. Uten nøkkel svarer vi med en tom liste.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  // Tål mellomrom og «Bearer » limt inn sammen med nøkkelen.
  const key = process.env.KASSALAPP_API_KEY?.trim().replace(/^Bearer\s+/i, "").replace(/^["']|["']$/g, "");
  if (!key || q.length < 2) return NextResponse.json({ products: [], enabled: !!key });

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });

  const isEan = /^\d{8,14}$/.test(q);
  const url = isEan
    ? `https://kassal.app/api/v1/products/ean/${q}`
    : `https://kassal.app/api/v1/products?search=${encodeURIComponent(q)}&size=20&unique=1`;

  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
  } catch (e) {
    console.error("[kassalapp] ingen svar", e);
    return NextResponse.json({ products: [], enabled: true, error: "Kassalapp svarer ikke" });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[kassalapp] ${res.status} for «${q}»: ${body.slice(0, 300)}`);
    return NextResponse.json({ products: [], enabled: true, error: `Kassalapp svarte ${res.status}` });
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
  return NextResponse.json({ products: products.slice(0, 10), enabled: true });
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
    category: cats[0]?.name ?? null,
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
