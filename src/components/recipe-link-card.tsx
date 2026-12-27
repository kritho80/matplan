"use client";

import { Icon } from "@/components/icon";
import { hostOf, useLinkPreview } from "@/lib/link-preview";

/**
 * Kort for en oppskrift fra en lenke: bilde, kilde og tid fra siden (hentes ved visning, lagres ikke),
 * og en knapp som åpner oppskriften i ny fane.
 */
export function RecipeLinkCard({ url, image }: { url: string; image?: string | null }) {
  const preview = useLinkPreview(url);
  const src = image || preview?.image;
  const meta = [preview?.source ?? hostOf(url), preview?.minutes && `${preview.minutes} min`]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="overflow-hidden card">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="aspect-[16/9] w-full bg-stone-100 object-cover" referrerPolicy="no-referrer" />
      ) : (
        <div className="flex aspect-[16/9] w-full items-center justify-center bg-stone-100 text-4xl text-stone-300">
          🍽️
        </div>
      )}
      <div className="flex items-center gap-3 p-3">
        <div className="min-w-0 flex-1">
          {preview?.title && <p className="truncate text-sm font-medium">{preview.title}</p>}
          <p className="truncate text-sm text-stone-500">Kilde: {meta}</p>
        </div>
        <a href={url} target="_blank" rel="noreferrer" className="btn-secondary min-h-11 shrink-0 text-sm">
          Åpne oppskrift <Icon name="external" size={16} />
        </a>
      </div>
    </div>
  );
}

/** Lite bilde til lister: eget bilde, ellers bildet fra oppskriftslenken. */
export function DishThumb({
  image,
  url,
  fallback,
  className = "h-12 w-12",
}: {
  image?: string | null;
  url?: string | null;
  fallback?: React.ReactNode;
  className?: string;
}) {
  const preview = useLinkPreview(image ? null : url);
  const src = image || preview?.image;
  if (!src) return fallback ? <>{fallback}</> : null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={`${className} shrink-0 rounded-xl bg-stone-100 object-cover`}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
}
