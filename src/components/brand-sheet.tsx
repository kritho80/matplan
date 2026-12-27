"use client";

import { Icon } from "@/components/icon";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/sheet";
import { ProductForm } from "@/components/product-form";
import { ProductThumb } from "@/components/product-thumb";
import { FavoriteStar, useFavorites } from "@/components/favorites-sheet";
import {
  loadVariants,
  productLabel,
  productSubtitle,
  fetchLivePrices,
  priceText,
  saveExternalProduct,
  searchExternalProducts,
  type ExternalProduct,
  type LivePrice,
} from "@/lib/products";
import { STORE_SEARCH } from "@/components/product-picker";
import type { Product } from "@/lib/types";

/**
 * Bytt mellom merkevarene som er koblet til en generell vare (f.eks. Lettmelk → Tine Ekstra lett 1,75 l).
 * «Husk for familien» lagrer valget, så oppskrifter med den generelle varen blir til denne i handlelisten.
 */
export function BrandSheet({
  generic,
  current,
  preferredId,
  onClose,
  onChoose,
  alwaysRemember,
}: {
  /** Familie → Varer: valget lagres alltid, uten avkrysning */
  alwaysRemember?: boolean;
  generic: Product | null;
  current: Product | null;
  preferredId: string | null;
  onClose: () => void;
  onChoose: (p: Product, remember: boolean) => Promise<void> | void;
}) {
  const [variants, setVariants] = useState<Product[] | null>(null);
  const [remember, setRemember] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const { isFavorite, toggle } = useFavorites();
  const [storeQ, setStoreQ] = useState("");
  const [store, setStore] = useState<{ products: ExternalProduct[]; error?: string } | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);

  // Butikksøk på den generelle varens navn (eller det du skriver), så merkevaren kobles riktig
  useEffect(() => {
    if (!generic || !STORE_SEARCH) return;
    const term = (storeQ || generic.name).trim();
    let alive = true;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const res = await searchExternalProducts(term, ctrl.signal);
      if (alive) setStore(res);
    }, storeQ ? 450 : 0);
    return () => {
      alive = false;
      clearTimeout(t);
      ctrl.abort();
    };
  }, [generic, storeQ]);

  // Dagens priser for merkevarene (hentes live fra Kassalapp, lagres ikke)
  const [prices, setPrices] = useState<Record<string, LivePrice>>({});
  useEffect(() => {
    if (!STORE_SEARCH || !variants?.length) return;
    let alive = true;
    fetchLivePrices(variants.map((v) => v.ean ?? "")).then((r) => alive && setPrices(r.prices));
    return () => {
      alive = false;
    };
  }, [variants]);
  const priceOf = (p: Product) => (p.ean ? prices[p.ean] : undefined);
  const cmp = (p: Product) => priceOf(p)?.unitPrice ?? priceOf(p)?.price ?? Infinity;
  const priced = (variants ?? []).filter((v) => cmp(v) < Infinity).length;
  const cheapestId = priced < 2 ? null : (variants ?? []).reduce<Product | null>((best, v) => (cmp(v) < (best ? cmp(best) : Infinity) ? v : best), null)?.id;

  async function pickStore(p: ExternalProduct) {
    if (!generic) return;
    setBusy(true);
    setStoreError(null);
    const res = await saveExternalProduct(p, generic.id);
    setBusy(false);
    if ("error" in res) return setStoreError(res.error);
    await choose(res);
  }

  useEffect(() => {
    if (!generic) return;
    let alive = true;
    loadVariants(generic.id).then((v) => alive && setVariants(v));
    return () => {
      alive = false;
    };
  }, [generic]);

  async function choose(p: Product) {
    setBusy(true);
    await onChoose(p, alwaysRemember || remember);
    setBusy(false);
    onClose();
  }

  const sortedVariants = [...(variants ?? [])].sort((a, b) => cmp(a) - cmp(b));
  const options = generic ? [generic, ...sortedVariants] : [];
  return (
    <Sheet open={!!generic} onClose={onClose} title={generic ? `Bytt ${generic.name.toLowerCase()}` : ""}>
      {generic && (
        <div className="space-y-4">
          {adding ? (
            <ProductForm
              generic={generic}
              onCancel={() => setAdding(false)}
              onSaved={(p) => {
                setAdding(false);
                choose(p);
              }}
            />
          ) : (
            <>
              <ul className="card divide-y divide-stone-100">
                {options.map((p) => {
                  const isGeneric = p.id === generic.id;
                  const selected = current?.id === p.id;
                  return (
                    <li key={p.id} className="flex items-center">
                      <button
                        type="button"
                        disabled={busy}
                        className={`flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left active:bg-stone-50 ${selected ? "bg-brand-50" : ""}`}
                        onClick={() => choose(p)}
                      >
                        <ProductThumb product={p} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{isGeneric ? `${p.name} (hvilken som helst)` : productLabel(p)}</span>
                          <span className="block truncate text-xs text-stone-500">
                            {isGeneric
                              ? "Generell vare, uten merke"
                              : [productSubtitle(p), priceOf(p) ? priceText(priceOf(p)!) : null].filter(Boolean).join(" · ")}
                            {p.id === preferredId && " · Familiens valg"}
                          </span>
                          <span className="block">
                            {p.id === cheapestId && (
                              <span className="rounded-full bg-emerald-50 px-1.5 text-[11px] font-semibold text-emerald-700">Billigst nå</span>
                            )}
                          </span>
                        </span>
                        {selected && <Icon name="check" className="text-brand-700" />}
                      </button>
                      {!isGeneric && (
                        <FavoriteStar on={isFavorite(p.id)} onToggle={() => toggle(p, !isFavorite(p.id))} label={productLabel(p)} />
                      )}
                    </li>
                  );
                })}
                {variants === null && <li className="px-3 py-3 text-sm text-stone-500">Henter …</li>}
              </ul>
              {!alwaysRemember && (
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" className="switch order-last ml-auto" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Husk valget for familien (også i oppskrifter som legges i handlelisten)
              </label>
              )}
              {STORE_SEARCH && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold">Fra butikken</p>
                  <input
                    className="input"
                    placeholder={`Søk, f.eks. tine ${generic.name.toLowerCase()}`}
                    value={storeQ}
                    onChange={(e) => setStoreQ(e.target.value)}
                    aria-label="Søk i butikken"
                  />
                  {store === null ? (
                    <p className="text-sm text-stone-500">Søker …</p>
                  ) : store.error ? (
                    <p className="text-sm text-amber-700">{store.error}</p>
                  ) : (
                    <ul className="card divide-y divide-stone-100">
                      {store.products
                        .filter((p) => !p.ean || !(variants ?? []).some((v) => v.ean === p.ean))
                        .map((p) => (
                          <li key={p.ean ?? p.external_id ?? p.name}>
                            <button
                              type="button"
                              disabled={busy}
                              className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-stone-50 disabled:opacity-50"
                              onClick={() => pickStore(p)}
                            >
                              <ProductThumb product={{ image_url: p.image_url, name: p.name }} size={36} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate">{productLabel(p)}</span>
                                <span className="block truncate text-xs text-stone-500">
                                  {[productSubtitle(p), p.price ? `${p.price.toFixed(2).replace(".", ",")} kr` : null, p.store]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              </span>
                            </button>
                          </li>
                        ))}
                      {!store.products.length && <li className="px-3 py-3 text-sm text-stone-500">Ingen treff i butikken.</li>}
                    </ul>
                  )}
                  {storeError && <p className="text-sm text-red-600">{storeError}</p>}
                </div>
              )}
              <button type="button" className="btn-secondary w-full" onClick={() => setAdding(true)}>
                <Icon name="plus" size={18} /> Legg inn ny merkevare av {generic.name.toLowerCase()}
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
