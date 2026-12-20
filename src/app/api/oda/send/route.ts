import { NextResponse, type NextRequest } from "next/server";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { createSupabaseServer } from "@/lib/supabase/server";
import {
  OdaAuthProvider,
  addToCart,
  connectOda,
  isConnected,
  odaEnabled,
  pickProduct,
  searchProducts,
} from "@/lib/server/oda";
import type { OdaSendLine, OdaSendResult } from "@/lib/oda";

export const maxDuration = 60;

/**
 * Legger varene i brukerens Oda-handlekurv: søker opp hver vare i Oda og legger inn beste treff.
 * Ingenting fra Oda lagres hos oss – bare svaret sendes tilbake til appen.
 */
export async function POST(request: NextRequest) {
  if (!odaEnabled()) return NextResponse.json({ error: "Oda er ikke slått på" }, { status: 503 });
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });
  if (!(await isConnected(supabase, user.id))) return NextResponse.json({ needsConnect: true });

  const body = (await request.json().catch(() => ({}))) as { lines?: unknown };
  const lines = (Array.isArray(body.lines) ? (body.lines as OdaSendLine[]) : [])
    .filter((l) => l && typeof l.query === "string" && l.query.trim())
    .slice(0, 150)
    .map((l) => ({
      id: String(l.id ?? l.query),
      name: String(l.name ?? l.query),
      query: l.query.trim().slice(0, 100),
      quantity: Math.min(50, Math.max(1, Math.round(Number(l.quantity) || 1))),
    }));
  if (!lines.length) return NextResponse.json({ error: "Ingen varer å sende" }, { status: 400 });

  const provider = new OdaAuthProvider(supabase, user.id, request.nextUrl.origin);
  try {
    const client = await connectOda(provider);
    try {
      const found = await searchProducts(client, [...new Set(lines.map((l) => l.query))]);
      const result: OdaSendResult = { url: "", added: [], missing: [] };
      const ops = new Map<number, number>();
      for (const l of lines) {
        const p = pickProduct(found.get(l.query) ?? []);
        if (!p) {
          result.missing.push({ id: l.id, name: l.name });
          continue;
        }
        ops.set(p.id, (ops.get(p.id) ?? 0) + l.quantity);
        result.added.push({ id: l.id, name: l.name, quantity: l.quantity, oda: p.name, brand: p.brand ?? null, price: p.price ?? null, thumbnail: p.thumbnail_url ?? null });
      }
      if (ops.size) {
        const cart = await addToCart(client, [...ops].map(([productId, quantity]) => ({ productId, quantity })));
        result.url = cart.url;
      }
      return NextResponse.json(result);
    } finally {
      await client.close().catch(() => {});
    }
  } catch (e) {
    if (e instanceof UnauthorizedError) return NextResponse.json({ needsConnect: true });
    console.error("oda send", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Oda svarer ikke" }, { status: 502 });
  }
}
