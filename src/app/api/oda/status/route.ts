import { NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { disconnectOda, isConnected, odaEnabled } from "@/lib/server/oda";

/** Er Oda-tilkoblingen slått på, og har brukeren koblet til kontoen sin? */
export async function GET() {
  if (!odaEnabled()) return NextResponse.json({ enabled: false, connected: false });
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });
  return NextResponse.json({ enabled: true, connected: await isConnected(supabase, user.id) });
}

/** Koble fra: tokenene slettes med en gang. */
export async function DELETE() {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });
  await disconnectOda(supabase, user.id);
  return NextResponse.json({ ok: true });
}
