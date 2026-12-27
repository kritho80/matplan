"use client";

import { Icon } from "@/components/icon";
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { ProductThumb } from "@/components/product-thumb";
import { ProductSuggestions } from "@/components/product-picker";
import { ProductForm } from "@/components/product-form";
import { loadFavorites, setFavorite } from "@/lib/favorites";
import { productLabel, productSubtitle } from "@/lib/products";
import type { Product } from "@/lib/types";

/** Familiens favorittvarer, og om et produkt er favoritt. Oppdateres live. */
export function useFavorites() {
  const { family, me } = useFamily();
  const [favorites, setFavorites] = useState<Product[]>([]);
  const reload = useCallback(async () => setFavorites(await loadFavorites(family.id)), [family.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const supabase = getSupabase();
    const channel = supabase
      .channel(`favorites:${family.id}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "family_favorites", filter: `family_id=eq.${family.id}` }, () => reload())
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "family_favorites" }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [family.id, reload]);

  const toggle = useCallback(
    async (p: Product, on: boolean) => {
      setFavorites((prev) => (on ? (prev.some((x) => x.id === p.id) ? prev : [...prev, p]) : prev.filter((x) => x.id !== p.id)));
      await setFavorite(family.id, me.id, p.id, on);
      reload();
    },
    [family.id, me.id, reload],
  );
  return { favorites, toggle, isFavorite: (id: string | null | undefined) => !!id && favorites.some((f) => f.id === id) };
}

/** ⭐-knapp for et produkt. */
export function FavoriteStar({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      className={`flex h-11 w-11 shrink-0 items-center justify-center text-xl ${on ? "text-amber-500" : "text-stone-300"}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={on}
      aria-label={on ? `Fjern ${label} fra favoritter` : `Legg ${label} til favoritter`}
    >
      <Icon name="star" size={22} filled={on} />
    </button>
  );
}

/**
 * Favorittlisten i handlelisten: trykk for å legge varen i listen. Søk for å legge til nye favoritter.
 */
export function FavoritesSheet({
  open,
  onClose,
  inList,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  /** Produkter som allerede står i handlelisten (ikke handlet) */
  inList: Set<string>;
  onAdd: (p: Product) => Promise<void> | void;
}) {
  const { favorites, toggle } = useFavorites();
  const [q, setQ] = useState("");
  const [newName, setNewName] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());

  async function add(p: Product) {
    setAdded((prev) => new Set(prev).add(p.id));
    await onAdd(p);
  }

  async function addFavorite(p: Product) {
    setQ("");
    setNewName(null);
    await toggle(p, true);
  }

  return (
    <Sheet open={open} onClose={onClose} title="Favoritter">
      <div className="space-y-4">
        {favorites.length ? (
          <ul className="card divide-y divide-stone-100">
            {favorites.map((p) => {
              const there = inList.has(p.id) || added.has(p.id);
              return (
                <li key={p.id} className="flex items-center gap-2 pl-3">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left" onClick={() => add(p)}>
                    <ProductThumb product={p} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{productLabel(p)}</span>
                      <span className="block truncate text-xs text-stone-500">{productSubtitle(p) || "Generell vare"}</span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-medium ${there ? "text-stone-500" : "bg-brand-100 text-brand-700"}`}>
                      {there ? "I listen" : "Legg til"}
                    </span>
                  </button>
                  <FavoriteStar on onToggle={() => toggle(p, false)} label={productLabel(p)} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">
            Ingen favoritter ennå. Søk etter en vare under, eller trykk på stjernen på en vare i handlelisten.
          </p>
        )}
        {newName !== null ? (
          <ProductForm initialName={newName} onCancel={() => setNewName(null)} onSaved={addFavorite} />
        ) : (
          <div className="card">
            <input
              className="w-full rounded-[1.375rem] px-4 py-3 outline-none"
              placeholder="Legg til favoritt, f.eks. Tine lettmelk"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Søk etter vare å legge til som favoritt"
            />
            <ProductSuggestions
              q={q}
              onPick={addFavorite}
              onNewProduct={(n) => setNewName(n)}
              onFreeText={(n) => setNewName(n)}
              freeTextLabel={(t) => `Lag nytt produkt «${t}»`}
              hideNewProduct
            />
          </div>
        )}
      </div>
    </Sheet>
  );
}
