import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { cheapestVariants } from "@/lib/server/cheapest";

/** Billigste merkevare i dag for generelle varer (brukes når uken legges i handlelisten). */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { ids?: unknown };
  const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 60);
  try {
    return NextResponse.json({ products: await cheapestVariants(supabase, ids) });
  } catch (e) {
    console.error("[cheapest]", e);
    return NextResponse.json({ products: {} });
  }
}
