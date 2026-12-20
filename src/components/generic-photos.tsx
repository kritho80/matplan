"use client";
/* eslint-disable @next/next/no-img-element -- bildene vises direkte fra Unsplash/Pexels (hotlinking), ikke via Next */

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { Sheet } from "@/components/sheet";
import { ProductThumb } from "@/components/product-thumb";
import { creditLink, SOURCE_LABEL, sourceHome, type StockPhoto } from "@/lib/photos";
import type { PhotoSource, Product } from "@/lib/types";

async function loadGenerics(): Promise<Product[]> {
  const { data } = await getSupabase().from("products").select("*").eq("kind", "generic").order("name");
  return (data as Product[]) ?? [];
}

/**
 * App-admin: velg et foto fra Unsplash eller Pexels til hver generell vare (i stedet for ikonet).
 * Bildet vises fra kilden, og fotografen krediteres.
 */
export function GenericPhotosEditor() {
  const [items, setItems] = useState<Product[] | null>(null);
  const [filter, setFilter] = useState<"missing" | "all">("missing");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Product | null>(null);

  useEffect(() => {
    loadGenerics().then(setItems);
  }, []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (items ?? []).filter((p) => (filter === "all" || !p.image_url) && (!needle || p.name.toLowerCase().includes(needle)));
  }, [items, filter, q]);
  const missing = items?.filter((p) => !p.image_url).length ?? 0;

  const saved = useCallback((p: Product) => {
    setItems((prev) => prev?.map((x) => (x.id === p.id ? p : x)) ?? null);
    setOpen(null);
  }, []);

  return (
    <div className="space-y-2">
      <p className="text-sm text-stone-500">
        Bare app-admin. Velg et bilde fra Unsplash eller Pexels til de generelle varene. Varer uten bilde viser ikonet som før.
      </p>
      <div className="flex gap-2">
        <button type="button" className={`chip ${filter === "missing" ? "bg-brand-600 text-white" : ""}`} onClick={() => setFilter("missing")}>
          Uten bilde{items ? ` (${missing})` : ""}
        </button>
        <button type="button" className={`chip ${filter === "all" ? "bg-brand-600 text-white" : ""}`} onClick={() => setFilter("all")}>
          Alle{items ? ` (${items.length})` : ""}
        </button>
      </div>
      <input className="input" placeholder="Finn vare …" value={q} onChange={(e) => setQ(e.target.value)} />
      {items === null ? (
        <p className="text-sm text-stone-400">Laster …</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-stone-400">{filter === "missing" ? "Alle varene har bilde. 🎉" : "Ingen treff."}</p>
      ) : (
        <ul className="card max-h-96 divide-y divide-stone-100 overflow-y-auto">
          {shown.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left" onClick={() => setOpen(p)}>
                <ProductThumb product={p} size={36} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="text-sm text-brand-700">{p.image_url ? "Bytt" : "Finn bilde"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <PhotoPickerSheet product={open} onClose={() => setOpen(null)} onSaved={saved} />
    </div>
  );
}

function PhotoPickerSheet({ product, onClose, onSaved }: { product: Product | null; onClose: () => void; onSaved: (p: Product) => void }) {
  const [q, setQ] = useState("");
  const [photos, setPhotos] = useState<StockPhoto[] | null>(null);
  const [enabled, setEnabled] = useState<Record<PhotoSource, boolean> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const search = useCallback(async (term: string) => {
    setPhotos(null);
    setError(null);
    try {
      const res = await fetch(`/api/products/photos?q=${encodeURIComponent(term)}`);
      const data = (await res.json()) as { photos?: StockPhoto[]; enabled?: Record<PhotoSource, boolean>; error?: string };
      setPhotos(data.photos ?? []);
      if (data.enabled) setEnabled(data.enabled);
      if (data.error) setError(data.error);
    } catch {
      setPhotos([]);
      setError("Bildesøket svarer ikke.");
    }
  }, []);

  useEffect(() => {
    if (!product) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQ(product.name);
    search(product.name);
  }, [product, search]);

  async function save(photo: StockPhoto | null) {
    if (!product) return;
    setSaving(photo ? `${photo.source}:${photo.id}` : "remove");
    setError(null);
    const res = await fetch("/api/products/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id, photo }),
    });
    const data = (await res.json().catch(() => ({}))) as { product?: Product; error?: string };
    setSaving(null);
    if (data.product) onSaved(data.product);
    else setError(data.error ?? "Kunne ikke lagre bildet.");
  }

  const noKeys = enabled && !enabled.unsplash && !enabled.pexels;

  return (
    <Sheet open={!!product} onClose={onClose} title={product ? `Bilde til ${product.name}` : "Bilde"}>
      <div className="space-y-3 p-5">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim().length >= 2) search(q.trim());
          }}
        >
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søkeord" />
          <button type="submit" className="btn-secondary">
            Søk
          </button>
        </form>
        <p className="text-xs text-stone-500">Tips: engelske søkeord («carrots», «lettuce») gir ofte bedre treff på Unsplash.</p>
        {noKeys && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            Bildesøket er ikke satt opp. Legg inn UNSPLASH_ACCESS_KEY og/eller PEXELS_API_KEY i Vercel.
          </p>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        {photos === null ? (
          <p className="text-sm text-stone-400">Søker …</p>
        ) : photos.length === 0 && !noKeys ? (
          <p className="text-sm text-stone-400">Ingen bilder. Prøv et annet søkeord.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {photos.map((p) => {
              const key = `${p.source}:${p.id}`;
              const current = product?.image_url === p.url;
              return (
                <li key={key} className={`overflow-hidden rounded-xl border ${current ? "border-brand-600 ring-2 ring-brand-200" : "border-stone-200"}`}>
                  <button type="button" className="block w-full" disabled={!!saving} onClick={() => save(p)} aria-label={`Velg bildet ${p.alt}`}>
                    <img src={p.preview} alt={p.alt} className="aspect-square w-full bg-stone-100 object-cover" loading="lazy" />
                  </button>
                  <div className="space-y-1 p-2">
                    <p className="truncate text-xs text-stone-500">
                      <a href={creditLink(p.source, p.creditProfileUrl)} target="_blank" rel="noreferrer" className="underline">
                        {p.credit}
                      </a>{" "}
                      på{" "}
                      <a href={sourceHome(p.source)} target="_blank" rel="noreferrer" className="underline">
                        {SOURCE_LABEL[p.source]}
                      </a>
                    </p>
                    <button type="button" className="btn-primary w-full py-2 text-sm" disabled={!!saving} onClick={() => save(p)}>
                      {saving === key ? "Lagrer …" : current ? "✓ Valgt" : "Velg"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {product?.image_url && (
          <button type="button" className="btn-ghost w-full text-red-600" disabled={!!saving} onClick={() => save(null)}>
            Fjern bildet (bruk ikonet)
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** Kreditering av fotografene (krav fra Unsplash og Pexels). Vises for alle på Familie-siden. */
export function PhotoCredits() {
  const [items, setItems] = useState<Product[] | null>(null);
  useEffect(() => {
    loadGenerics().then((l) => setItems(l.filter((p) => p.image_source && p.image_credit)));
  }, []);
  if (!items?.length) return null;
  return (
    <details className="card p-4 text-sm">
      <summary className="cursor-pointer font-medium">Bilder av varer ({items.length})</summary>
      <p className="mt-2 text-stone-500">
        Bildene av de generelle varene er fra{" "}
        <a className="underline" href={sourceHome("unsplash")} target="_blank" rel="noreferrer">
          Unsplash
        </a>{" "}
        og{" "}
        <a className="underline" href={sourceHome("pexels")} target="_blank" rel="noreferrer">
          Pexels
        </a>
        .
      </p>
      <ul className="mt-2 space-y-1">
        {items.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            <ProductThumb product={p} size={24} />
            <span className="min-w-0 flex-1 truncate">
              {p.name}:{" "}
              <a className="underline" href={creditLink(p.image_source!, p.image_credit_url ?? sourceHome(p.image_source!))} target="_blank" rel="noreferrer">
                {p.image_credit}
              </a>{" "}
              på {SOURCE_LABEL[p.image_source!]}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
