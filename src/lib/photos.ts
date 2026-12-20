import type { PhotoSource } from "@/lib/types";

/** Et bildetreff fra Unsplash eller Pexels. */
export type StockPhoto = {
  source: PhotoSource;
  id: string;
  /** Kvadratisk, lite bilde som lagres som products.image_url (vises fra kilden). */
  url: string;
  /** Større forhåndsvisning i velgeren. */
  preview: string;
  alt: string;
  credit: string;
  /** Lenke til bildet hos kilden (kreditering). */
  creditUrl: string;
  creditProfileUrl: string;
  /** Unsplash: må kalles når bildet tas i bruk (krav i API-retningslinjene). */
  downloadLocation?: string;
};

export const SOURCE_LABEL: Record<PhotoSource, string> = { unsplash: "Unsplash", pexels: "Pexels" };

const UTM = "utm_source=matplan&utm_medium=referral";

/** Lenke til kilden med UTM-parametrene Unsplash krever i krediteringen. */
export function creditLink(source: PhotoSource, url: string) {
  if (source !== "unsplash") return url;
  return url + (url.includes("?") ? "&" : "?") + UTM;
}

export function sourceHome(source: PhotoSource) {
  return source === "unsplash" ? `https://unsplash.com/?${UTM}` : "https://www.pexels.com";
}
