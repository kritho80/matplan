import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { KassalError, blockFor, getKey, searchKassal } from "@/lib/server/kassalapp";

/**
 * Søker i Kassalapp (kassal.app) og returnerer produkter i vårt format.
 * Nøkkelen KASSALAPP_API_KEY ligger bare på serveren. Uten nøkkel svarer vi med en tom liste.
 */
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
        blockFor(e.retryAfter ?? 60);
        return NextResponse.json({ products: [], enabled: true, error: "Butikksøket har nådd grensen sin. Prøv igjen om et minutt." });
      }
      if (e.status === 0) return NextResponse.json({ products: [], enabled: true, error: "Butikksøket er opptatt. Prøv igjen om litt." });
      return NextResponse.json({ products: [], enabled: true, error: `Kassalapp svarte ${e.status}` });
    }
    console.error("[kassalapp] ingen svar", e);
    return NextResponse.json({ products: [], enabled: true, error: "Kassalapp svarer ikke" });
  }
}

