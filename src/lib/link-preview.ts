"use client";

import { useEffect, useState } from "react";

/** Forhåndsvisning av en oppskriftslenke. Hentes fra siden ved visning og lagres ikke (bare i minnet i økten). */
export type LinkPreview = {
  title: string | null;
  image: string | null;
  source: string;
  minutes: number | null;
  servings: number | null;
};

const previews = new Map<string, Promise<LinkPreview | null>>();

export function isHttpUrl(url: string | null | undefined): url is string {
  return !!url && /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url.trim());
}

export function loadPreview(url: string): Promise<LinkPreview | null> {
  let p = previews.get(url);
  if (!p) {
    p = fetch(`/api/recipes/preview?url=${encodeURIComponent(url)}`)
      .then((r) => (r.ok ? (r.json() as Promise<LinkPreview>) : null))
      .catch(() => null);
    previews.set(url, p);
  }
  return p;
}

export function useLinkPreview(url: string | null | undefined): LinkPreview | null {
  const [state, setState] = useState<{ url: string; preview: LinkPreview | null } | null>(null);
  useEffect(() => {
    if (!isHttpUrl(url)) return;
    let alive = true;
    loadPreview(url.trim()).then((p) => alive && setState({ url, preview: p }));
    return () => {
      alive = false;
    };
  }, [url]);
  return state && state.url === url ? state.preview : null;
}

/** «matprat.no» fra en lenke, til bruk før forhåndsvisningen er hentet. */
export function hostOf(url: string | null | undefined): string | null {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}
