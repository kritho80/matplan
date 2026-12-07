"use client";

import { useEffect, useState } from "react";
import { Sheet } from "@/components/sheet";
import { ProductForm } from "@/components/product-form";
import { ProductThumb } from "@/components/product-thumb";
import { FavoriteStar, useFavorites } from "@/components/favorites-sheet";
import { loadVariants, productLabel, productSubtitle } from "@/lib/products";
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

  const options = generic ? [generic, ...(variants ?? [])] : [];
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
                            {isGeneric ? "Generell vare, uten merke" : productSubtitle(p)}
                            {p.id === preferredId && " · Familiens valg"}
                          </span>
                        </span>
                        {selected && <span className="text-brand-700">✓</span>}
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
                <input type="checkbox" className="h-5 w-5" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Husk valget for familien (også i oppskrifter som legges i handlelisten)
              </label>
              )}
              <button type="button" className="btn-secondary w-full" onClick={() => setAdding(true)}>
                + Legg inn ny merkevare av {generic.name.toLowerCase()}
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
