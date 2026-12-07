import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import type { LivePrice } from "@/lib/products";
import { KassalError, blockFor, fetchPrices, getKey } from "@/lib/server/kassalapp";

/**
 * Dagens priser fra Kassalapp for en liste EAN-er (billigste butikk per vare).
 * Prisene lagres ikke i databasen (Thomas: prisene endrer seg), bare et kort mellomlager i minnet.
 */

const CACHE_MS = 30 * 60 * 1000;
const cache = new Map<string, { at: number; price: LivePrice | null }>();

export async function POST(request: NextRequest) {
  const key = getKey();
  const body = (await request.json().catch(() => ({}))) as { eans?: unknown };
  const eans = [...new Set((Array.isArray(body.eans) ? body.eans : []).map(String).filter((e) => /^\d{8,14}$/.test(e)))].slice(0, 100);
  if (!key || !eans.length) return NextResponse.json({ prices: {}, enabled: !!key });

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });

  const prices: Record<string, LivePrice> = {};
  const missing: string[] = [];
  for (const e of eans) {
    const hit = cache.get(e);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      if (hit.price) prices[e] = hit.price;
    } else missing.push(e);
  }
  if (missing.length) {
    try {
      const found = await fetchPrices(missing);
      for (const e of missing) {
        cache.set(e, { at: Date.now(), price: found[e] ?? null });
        if (found[e]) prices[e] = found[e];
      }
      if (cache.size > 5000) cache.delete(cache.keys().next().value!);
    } catch (e) {
      if (e instanceof KassalError) {
        if (e.status === 429) blockFor(e.retryAfter ?? 60);
        return NextResponse.json({ prices, enabled: true, error: e.status === 0 ? "Prissøket er opptatt. Prøv igjen om litt." : `Kassalapp svarte ${e.status}` });
      }
      return NextResponse.json({ prices, enabled: true, error: "Kassalapp svarer ikke" });
    }
  }
  return NextResponse.json({ prices, enabled: true });
}

