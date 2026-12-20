import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { pexelsKey, searchPexels, searchUnsplash, trackUnsplashDownload, unsplashKey } from "@/lib/server/stock-photos";
import type { StockPhoto } from "@/lib/photos";

/** Søk etter bilder av en generell vare i Unsplash og Pexels (for app-admin). */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const enabled = { unsplash: !!unsplashKey(), pexels: !!pexelsKey() };
  if (q.length < 2) return NextResponse.json({ photos: [], enabled });

  const supabase = await createSupabaseServer();
  if (!(await isAdmin(supabase))) return NextResponse.json({ error: "Bare app-admin kan velge bilder." }, { status: 403 });

  const [u, p] = await Promise.allSettled([searchUnsplash(q), searchPexels(q)]);
  const errors = [u, p].filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason?.message ?? r));
  const lists = [u, p].map((r) => (r.status === "fulfilled" ? r.value : []));
  // Fletter treffene, så begge kildene vises øverst
  const photos: StockPhoto[] = [];
  for (let i = 0; i < Math.max(...lists.map((l) => l.length), 0); i++) for (const l of lists) if (l[i]) photos.push(l[i]);
  return NextResponse.json({ photos, enabled, error: errors.join(" · ") || undefined });
}

/** Lagrer valgt bilde på en generell vare. RLS sørger for at bare app-admin kan endre generelle varer. */
export async function POST(request: NextRequest) {
  const { productId, photo } = (await request.json().catch(() => ({}))) as { productId?: string; photo?: StockPhoto | null };
  if (!productId) return NextResponse.json({ error: "Mangler vare." }, { status: 400 });

  const supabase = await createSupabaseServer();
  if (!(await isAdmin(supabase))) return NextResponse.json({ error: "Bare app-admin kan velge bilder." }, { status: 403 });

  const okHost = (u: string) => /^https:\/\/(images\.unsplash\.com|images\.pexels\.com)\//.test(u);
  if (photo && (!okHost(photo.url) || (photo.source !== "unsplash" && photo.source !== "pexels"))) {
    return NextResponse.json({ error: "Ukjent bildekilde." }, { status: 400 });
  }
  const row = photo
    ? { image_url: photo.url, image_source: photo.source, image_credit: photo.credit.slice(0, 120), image_credit_url: photo.creditUrl }
    : { image_url: null, image_source: null, image_credit: null, image_credit_url: null };
  const { data, error } = await supabase.from("products").update(row).eq("id", productId).select("*").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Fant ikke varen, eller du har ikke lov til å endre den." }, { status: 404 });
  if (photo?.source === "unsplash" && photo.downloadLocation) await trackUnsplashDownload(photo.downloadLocation);
  return NextResponse.json({ product: data });
}

async function isAdmin(supabase: Awaited<ReturnType<typeof createSupabaseServer>>) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await supabase.rpc("is_app_admin");
  return !!data;
}
