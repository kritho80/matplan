import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { fetchPreview } from "@/lib/server/recipe-page";

/**
 * Forhåndsvisning av en oppskriftslenke (tittel, bilde, kilde, tid, porsjoner) – som en lenkeforhåndsvisning.
 * Hentes fra siden hver gang og lagres ikke; bildet vises fra kildesiden. Bare kortvarig nettleser-cache.
 */
export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });
  const url = request.nextUrl.searchParams.get("url");
  if (!url) return NextResponse.json({ error: "Mangler lenke." }, { status: 400 });
  const p = await fetchPreview(url);
  if ("error" in p) return NextResponse.json({ error: p.error }, { status: p.status });
  return NextResponse.json(
    {
      title: p.title,
      url: p.url,
      image: p.image,
      source: p.source,
      minutes: p.minutes,
      servings: p.servings,
    },
    { headers: { "Cache-Control": "private, max-age=3600" } },
  );
}
