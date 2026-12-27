"use client";
/* eslint-disable @next/next/no-img-element -- bilder fra Supabase Storage */

import { Icon } from "@/components/icon";
import { useRef, useState } from "react";
import { importDishImage, uploadDishImage } from "@/lib/images";
import { isHttpUrl, useLinkPreview } from "@/lib/link-preview";

/** Bilde av retten: ta bilde / velg fra telefonen, eller lim inn en lenke (bilde eller oppskriftsside). */
export function DishImageInput({
  familyId,
  value,
  onChange,
  recipeUrl,
}: {
  familyId: string;
  value: string | null;
  onChange: (url: string | null) => void;
  recipeUrl?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("Laster opp …");
    setError(null);
    const res = await uploadDishImage(familyId, file);
    setBusy(null);
    if ("error" in res) setError(res.error);
    else onChange(res.url);
  }

  async function fromLink(url: string) {
    if (!url.trim()) return;
    setBusy("Henter bilde …");
    setError(null);
    const res = await importDishImage(familyId, url.trim());
    setBusy(null);
    if ("error" in res) setError(res.error);
    else {
      onChange(res.url);
      setLinkOpen(false);
      setLink("");
    }
  }

  const canUseRecipe = isHttpUrl(recipeUrl);
  // Uten eget bilde vises bildet fra oppskriftssiden (hentes ved visning, lagres ikke)
  const preview = useLinkPreview(!value && canUseRecipe ? recipeUrl!.trim() : null);

  return (
    <div className="space-y-2">
      {value ? (
        <div className="relative overflow-hidden rounded-xl bg-stone-100">
          <img src={value} alt="Bilde av retten" className="aspect-[4/3] w-full object-cover" />
          <button
            type="button"
            className="absolute top-2 right-2 rounded-full bg-black/60 px-3 py-1.5 text-sm text-white"
            onClick={() => onChange(null)}
          >
            Fjern
          </button>
        </div>
      ) : canUseRecipe && preview?.image ? (
        <img
          src={preview.image}
          alt="Bilde fra oppskriften"
          className="aspect-[4/3] w-full rounded-xl bg-stone-100 object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="flex aspect-[4/3] w-full items-center justify-center rounded-[1.375rem] bg-fill text-4xl text-stone-300">
          {busy ? <span className="text-sm text-stone-500">{busy}</span> : "🍽"}
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary py-2.5 text-sm" onClick={() => fileRef.current?.click()} disabled={!!busy}>
          <Icon name="camera" size={18} /> Ta eller velg bilde
        </button>
        <button type="button" className="btn-secondary py-2.5 text-sm" onClick={() => setLinkOpen((o) => !o)} disabled={!!busy}>
          <Icon name="link" size={18} /> Lim inn lenke
        </button>
      </div>
      {!value && canUseRecipe && preview?.image && (
        <p className="text-xs text-stone-500">
          Bildet vises fra {preview.source} og lagres ikke hos oss. Ta et eget bilde for å bruke det i stedet.
        </p>
      )}
      {linkOpen && (
        <div className="flex gap-2">
          <input
            className="input"
            type="url"
            inputMode="url"
            autoFocus
            placeholder="Lenke til et bilde"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                fromLink(link);
              }
            }}
          />
          <button type="button" className="btn-primary px-4" onClick={() => fromLink(link)} disabled={!link.trim() || !!busy}>
            Hent
          </button>
        </div>
      )}
      {busy && value && <p className="text-sm text-stone-500">{busy}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
