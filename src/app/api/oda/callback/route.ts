import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@modelcontextprotocol/sdk/client/auth.js";
import { createSupabaseServer } from "@/lib/supabase/server";
import { ODA_MCP_URL, OdaAuthProvider, checkState, clearPkceCookies } from "@/lib/server/oda";

/** Oda sender brukeren hit etter godkjenning. Tokenene lagres kryptert, så sendes listen. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const params = request.nextUrl.searchParams;
  const back = (q: string) => NextResponse.redirect(`${origin}/handleliste?${q}`);
  const fail = (m: string) => back(`oda=feil&melding=${encodeURIComponent(m)}`);

  if (params.get("error")) return fail(params.get("error_description") || "Tilkoblingen ble avbrutt");
  const code = params.get("code");
  if (!code || !(await checkState(params.get("state")))) return fail("Innloggingen hos Oda kunne ikke bekreftes. Prøv igjen.");

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/logg-inn?next=/handleliste`);

  const provider = new OdaAuthProvider(supabase, user.id, origin);
  try {
    await auth(provider, { serverUrl: ODA_MCP_URL, authorizationCode: code });
    await clearPkceCookies();
    return back("oda=send");
  } catch (e) {
    console.error("oda callback", e);
    return fail(e instanceof Error ? e.message : "Fikk ikke koblet til Oda");
  }
}
