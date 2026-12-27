"use client";

import { Icon } from "@/components/icon";
import { useEffect, useRef, useState } from "react";
import {
  categoryLabel,
  productLabel,
  productSubtitle,
  saveExternalProduct,
  searchExternalProducts,
  searchProducts,
  type ExternalProduct,
} from "@/lib/products";
import type { Product } from "@/lib/types";
import { useRegistry } from "@/components/spelling-hint";
import { findExact, suggestSpelling } from "@/lib/registry";
import { ProductThumb } from "@/components/product-thumb";

/**
 * Butikksøk (Kassalapp) er på (Thomas 2026-12-07: bruk API-et så mye som mulig, privat bruk med hobbynøkkel).
 * Slås av med NEXT_PUBLIC_STORE_SEARCH=false.
 */
export const STORE_SEARCH = process.env.NEXT_PUBLIC_STORE_SEARCH !== "false";

/** Søker i produktregisteret (og ev. i butikkene) mens du skriver. */
export function useProductSearch(q: string) {
  const [local, setLocal] = useState<Product[]>([]);
  const [external, setExternal] = useState<ExternalProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [storeNote, setStoreNote] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    const id = ++seq.current;
    const ctrl = new AbortController();
    // Butikksøket har en grense på 60 kall i minuttet: vi venter til du har stoppet å skrive.
    const t = setTimeout(async () => {
      if (term.length < 2) {
        setLocal([]);
        setExternal([]);
        setStoreNote(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      const [l, e] = await Promise.all([
        searchProducts(term),
        STORE_SEARCH ? searchExternalProducts(term, ctrl.signal) : Promise.resolve({ products: [] as ExternalProduct[], enabled: true, error: undefined as string | undefined }),
      ]);
      if (id !== seq.current) return;
      const known = new Set(l.map((p) => p.ean).filter(Boolean));
      setLocal(l);
      setExternal(e.products.filter((p) => !p.ean || !known.has(p.ean)));
      setStoreNote(e.error ?? (e.enabled ? null : "Butikksøk er ikke satt opp – søker bare i eget register."));
      setLoading(false);
    }, 450);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  return { local, external, loading, storeNote };
}

/** Forslagsliste: produkter fra registeret, fra butikkene, og valg for nytt produkt eller ren tekst. */
export function ProductSuggestions({
  q,
  onPick,
  onFreeText,
  onNewProduct,
  freeTextLabel,
  hideNewProduct,
}: {
  q: string;
  onPick: (p: Product) => void;
  onFreeText: (text: string) => void;
  onNewProduct: (name: string) => void;
  freeTextLabel?: (term: string) => string;
  hideNewProduct?: boolean;
}) {
  const { local, external, loading, storeNote } = useProductSearch(q);
  const registry = useRegistry();
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pickExternal(p: ExternalProduct) {
    setSaving(p.ean ?? p.name);
    setError(null);
    const res = await saveExternalProduct(p);
    setSaving(null);
    if ("error" in res) setError(res.error);
    else onPick(res);
  }

  const term = q.trim();
  if (!term) return null;
  // Ingen treff i registeret: kanskje en skrivefeil («cherry tomtat») eller en annen skrivemåte
  const exact = registry && !loading && !local.length ? findExact(term, registry) : null;
  const similar = exact ? [exact] : registry && !loading && !local.length ? suggestSpelling(term, registry) : [];
  return (
    <div>
      {similar.length > 0 && <p className="px-3 pt-3 text-sm font-medium text-amber-900">Mener du:</p>}
      <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto">
        {[...similar, ...local].map((p) => (
          <li key={p.id}>
            <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left active:bg-stone-50" onClick={() => onPick(p)}>
              <ProductThumb product={p} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{productLabel(p)}</span>
                <span className="block truncate text-xs text-stone-500">
                  {p.kind === "generic"
                    ? ["Generell vare", categoryLabel(p.category)].filter(Boolean).join(" · ")
                    : productSubtitle(p) || categoryLabel(p.category) || "Produkt"}
                </span>
              </span>
            </button>
          </li>
        ))}
        {external.map((p) => (
          <li key={`x-${p.ean ?? p.external_id ?? p.name}`}>
            <button
              type="button"
              className="flex w-full items-center gap-3 px-3 py-2 text-left active:bg-stone-50 disabled:opacity-50"
              disabled={!!saving}
              onClick={() => pickExternal(p)}
            >
              <ProductThumb product={{ image_url: p.image_url, name: p.name }} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{productLabel(p)}</span>
                <span className="block truncate text-xs text-stone-500">
                  {[productSubtitle(p), p.price ? `${p.price.toFixed(2).replace(".", ",")} kr` : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-xs text-stone-400">{saving === (p.ean ?? p.name) ? "Lagrer …" : "Fra butikk"}</span>
            </button>
          </li>
        ))}
        {term.length >= 2 && loading && local.length === 0 && external.length === 0 && (
          <li className="px-3 py-3 text-sm text-stone-500">Søker …</li>
        )}
        {!hideNewProduct && (
          <li>
            <button type="button" className="w-full px-3 py-3 text-left text-sm font-medium text-brand-700" onClick={() => onNewProduct(term)}>
              Legg til «{term}» som nytt produkt
            </button>
          </li>
        )}
        <li>
          <button type="button" className="w-full px-3 py-3 text-left text-sm text-stone-600" onClick={() => onFreeText(term)}>
            {freeTextLabel ? freeTextLabel(term) : `Bruk «${term}» som tekst uten produkt`}
          </button>
        </li>
      </ul>
      {term.length >= 2 && storeNote && !loading && <p className="px-3 pb-2 text-xs text-stone-500">{storeNote}</p>}
      {error && <p className="px-3 pb-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** Søkefelt med forslag, brukt av «+ Legg til ingrediens». */
export function ProductPicker({
  onPick,
  onFreeText,
  onNewProduct,
  onClose,
}: {
  onPick: (p: Product) => void;
  onFreeText: (text: string) => void;
  onNewProduct: (name: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  return (
    <div className="card">
      <div className="flex items-center gap-2 border-b border-stone-100 px-3">
        <Icon name="search" size={18} className="text-stone-400" />
        <input
          className="min-w-0 flex-1 py-3 outline-none"
          autoFocus
          placeholder="Søk etter produkt eller ingrediens"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "Enter") {
              e.preventDefault();
              if (q.trim()) onFreeText(q.trim());
            }
          }}
          aria-label="Søk etter produkt"
        />
        <button type="button" className="px-1 py-2 text-sm font-medium text-brand-700" onClick={onClose}>
          Avbryt
        </button>
      </div>
      <ProductSuggestions q={q} onPick={onPick} onFreeText={onFreeText} onNewProduct={onNewProduct} />
    </div>
  );
}
