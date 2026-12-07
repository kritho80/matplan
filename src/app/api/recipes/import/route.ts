import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { fetchRecipe } from "@/lib/server/recipe-page";

/**
 * Henter én oppskrift fra en lenke (matprat.no, godt.no, tine.no, meny.no …) ved å lese
 * schema.org/Recipe på siden. Vi søker ikke i sidene, vi leser bare lenken brukeren limer inn.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });
  const { url } = (await request.json().catch(() => ({}))) as { url?: string };
  if (!url)
    return NextResponse.json({ error: "Mangler lenke." }, { status: 400 });
  const result = await fetchRecipe(url);
  if ("error" in result)
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  return NextResponse.json(result);
}
