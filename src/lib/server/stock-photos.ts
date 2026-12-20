import "server-only";
import type { StockPhoto } from "@/lib/photos";

/**
 * Bildesøk i Unsplash og Pexels. Nøklene UNSPLASH_ACCESS_KEY og PEXELS_API_KEY ligger bare på serveren.
 * Bildene vises direkte fra kildene (hotlinking), slik begge lisensene forventer.
 */
const clean = (v?: string) => v?.trim().replace(/^["']|["']$/g, "") || undefined;
export const unsplashKey = () => clean(process.env.UNSPLASH_ACCESS_KEY);
export const pexelsKey = () => clean(process.env.PEXELS_API_KEY);

const THUMB = 200;

type UnsplashPhoto = {
  id: string;
  alt_description: string | null;
  description: string | null;
  urls: { raw: string; small: string };
  links: { html: string; download_location: string };
  user: { name: string; links: { html: string } };
};

type PexelsPhoto = {
  id: number;
  alt: string | null;
  url: string;
  photographer: string;
  photographer_url: string;
  src: { original: string; medium: string };
};

export async function searchUnsplash(q: string, perPage = 12): Promise<StockPhoto[]> {
  const key = unsplashKey();
  if (!key) return [];
  const url = new URL("https://api.unsplash.com/search/photos");
  url.searchParams.set("query", q);
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("content_filter", "high");
  const res = await fetch(url, { headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" }, cache: "no-store" });
  if (!res.ok) throw new Error(`Unsplash svarte ${res.status}`);
  const data = (await res.json()) as { results: UnsplashPhoto[] };
  return data.results.map((p) => ({
    source: "unsplash",
    id: p.id,
    url: `${p.urls.raw}${p.urls.raw.includes("?") ? "&" : "?"}w=${THUMB}&h=${THUMB}&fit=crop&auto=format&q=70`,
    preview: p.urls.small,
    alt: p.alt_description ?? p.description ?? "",
    credit: p.user.name,
    creditUrl: p.links.html,
    creditProfileUrl: p.user.links.html,
    downloadLocation: p.links.download_location,
  }));
}

export async function searchPexels(q: string, perPage = 12): Promise<StockPhoto[]> {
  const key = pexelsKey();
  if (!key) return [];
  const url = new URL("https://api.pexels.com/v1/search");
  url.searchParams.set("query", q);
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("locale", "nb-NO");
  const res = await fetch(url, { headers: { Authorization: key }, cache: "no-store" });
  if (!res.ok) throw new Error(`Pexels svarte ${res.status}`);
  const data = (await res.json()) as { photos: PexelsPhoto[] };
  return data.photos.map((p) => ({
    source: "pexels",
    id: String(p.id),
    url: `${p.src.original}?auto=compress&cs=tinysrgb&w=${THUMB}&h=${THUMB}&fit=crop`,
    preview: p.src.medium,
    alt: p.alt ?? "",
    credit: p.photographer,
    creditUrl: p.url,
    creditProfileUrl: p.photographer_url,
  }));
}

/** Unsplash krever at download_location kalles når et bilde tas i bruk. */
export async function trackUnsplashDownload(downloadLocation: string) {
  const key = unsplashKey();
  if (!key || !downloadLocation.startsWith("https://api.unsplash.com/")) return;
  await fetch(downloadLocation, { headers: { Authorization: `Client-ID ${key}` }, cache: "no-store" }).catch(() => undefined);
}
