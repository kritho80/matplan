import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@modelcontextprotocol/sdk/client/auth.js";
import { createSupabaseServer } from "@/lib/supabase/server";
import { ODA_MCP_URL, OdaAuthProvider, odaEnabled } from "@/lib/server/oda";

/** Starter innlogging hos Oda (OAuth med PKCE). Tilbake til handlelisten etterpå. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const back = (q: string) => NextResponse.redirect(`${origin}/handleliste?${q}`);
  if (!odaEnabled()) return back("oda=av");

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/logg-inn?next=/handleliste`);

  const provider = new OdaAuthProvider(supabase, user.id, origin);
  try {
    const result = await auth(provider, { serverUrl: ODA_MCP_URL });
    if (result === "REDIRECT" && provider.authorizationUrl) return NextResponse.redirect(provider.authorizationUrl);
    return back("oda=send");
  } catch (e) {
    console.error("oda connect", e);
    return back(`oda=feil&melding=${encodeURIComponent(e instanceof Error ? e.message : "Fikk ikke kontakt med Oda")}`);
  }
}
