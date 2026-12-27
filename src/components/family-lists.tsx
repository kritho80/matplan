"use client";

import { Icon } from "@/components/icon";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { ProductThumb } from "@/components/product-thumb";
import { loadFamilyLists, neededByKey, shoppingKeyOf, type FamilyListWithItems, type ShoppingRef } from "@/lib/family-lists";
import type { ProductPrefs } from "@/lib/week-sync";
import type { FamilyListItem } from "@/lib/types";

/** Familiens faste lister med varer. Oppdateres live. */
export function useFamilyLists() {
  const { family } = useFamily();
  const [lists, setLists] = useState<FamilyListWithItems[]>([]);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLists(await loadFamilyLists(family.id));
    setLoading(false);
  }, [family.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const supabase = getSupabase();
    const filter = `family_id=eq.${family.id}`;
    const channel = supabase
      .channel(`family-lists:${family.id}:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "family_lists", filter }, () => reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "family_list_items", filter }, () => reload())
      // Sletting har bare primærnøkkelen, så filteret treffer ikke
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "family_lists" }, () => reload())
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "family_list_items" }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [family.id, reload]);
  return { lists, setLists, loading, reload };
}

export const LIST_EMOJIS = ["📋", "🧺", "🥛", "🧻", "🏡", "🏔️", "🎉", "🎄", "👶", "🐶"];

export function listTitle(l: { name: string; emoji: string | null }) {
  return `${l.emoji ?? "📋"} ${l.name}`;
}

/**
 * Varene på en liste, hver med en bryter: «+ Legg til» legger varen i handlelisten,
 * «✓ I handlelisten» tar den ut igjen. «Legg alle» øverst.
 */
export function ListToShop({
  list,
  shopping,
  prefs,
  onAdd,
  onRemove,
  onDelete,
}: {
  list: FamilyListWithItems;
  /** Varene i handlelisten */
  shopping: ShoppingRef[];
  prefs?: ProductPrefs;
  onAdd: (items: FamilyListItem[]) => Promise<void> | void;
  /** Fjern disse radene fra handlelisten */
  onRemove: (ids: string[]) => Promise<void> | void;
  /** ✕ fjerner varen fra den faste listen (bare på listesiden) */
  onDelete?: (item: FamilyListItem) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const byKey = neededByKey(shopping);
  const rowsFor = (i: FamilyListItem) => byKey.get(shoppingKeyOf(i, prefs)) ?? [];
  const missing = list.items.filter((i) => !rowsFor(i).length);

  async function run(key: string, fn: () => Promise<void> | void) {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  function toggle(i: FamilyListItem) {
    const rows = rowsFor(i);
    // Bare varer lagt inn for hånd tas ut; varer fra en middag får stå
    const manual = rows.filter((r) => !r.meal_entry_id);
    if (!rows.length) return run(i.id, () => onAdd([i]));
    if (manual.length) return run(i.id, () => onRemove(manual.map((r) => r.id)));
  }

  if (!list.items.length)
    return onDelete ? null : (
      <p className="text-sm text-stone-500">
        Listen er tom.{" "}
        <Link href={`/handleliste/lister/${list.id}`} className="font-medium text-brand-700">
          Legg til varer
        </Link>
      </p>
    );

  return (
    <div className="space-y-3">
      <button type="button" className="btn-primary w-full" disabled={!missing.length || !!busy} onClick={() => run("all", () => onAdd(missing))}>
        {busy === "all"
          ? "Legger til …"
          : missing.length
            ? `Legg ${missing.length === list.items.length ? "alle" : missing.length === 1 ? "den som mangler" : `de ${missing.length} som mangler`} i handlelisten`
            : "Alt ligger i handlelisten"}
      </button>
      <ul className="card divide-y divide-stone-100">
        {list.items.map((i) => {
          const rows = rowsFor(i);
          const there = rows.length > 0;
          const fromMeal = there && rows.every((r) => r.meal_entry_id);
          return (
            <li key={i.id} className="flex items-center gap-2 pl-3">
              {i.product ? <ProductThumb product={i.product} size={36} /> : <span className="w-9 shrink-0 text-center text-stone-400">•</span>}
              <span className="min-w-0 flex-1 py-3">
                <span className="line-clamp-2 break-words leading-snug">{i.name}</span>
                {fromMeal && <span className="block truncate text-xs text-stone-500">Ligger der fra en middag</span>}
              </span>
              <button
                type="button"
                className={`min-h-11 shrink-0 rounded-full px-3 text-sm font-medium disabled:opacity-60 ${
                  there ? "text-stone-500" : "bg-brand-100 text-brand-700"
                } ${onDelete ? "" : "mr-3"}`}
                disabled={!!busy || fromMeal}
                aria-pressed={there}
                onClick={() => toggle(i)}
              >
                {busy === i.id ? "…" : there ? "I handlelisten" : "Legg til"}
              </button>
              {onDelete && (
                <button
                  type="button"
                  className="flex h-11 w-11 shrink-0 items-center justify-center text-stone-400"
                  onClick={() => onDelete(i)}
                  aria-label={`Fjern ${i.name} fra listen`}
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Ark i handlelisten: velg en av familiens faste lister og legg varer fra den i handlelisten. */
export function FamilyListsSheet({
  open,
  onClose,
  shopping,
  prefs,
  onAdd,
  onRemove,
}: {
  open: boolean;
  onClose: () => void;
  shopping: ShoppingRef[];
  prefs?: ProductPrefs;
  onAdd: (items: FamilyListItem[]) => Promise<void> | void;
  onRemove: (ids: string[]) => Promise<void> | void;
}) {
  const { lists, loading } = useFamilyLists();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = lists.find((l) => l.id === chosenId) ?? (lists.length === 1 ? lists[0] : null);

  return (
    <Sheet open={open} onClose={onClose} title={chosen ? listTitle(chosen) : "Faste lister"}>
      <div className="space-y-4">
        {loading ? (
          <p className="text-sm text-stone-500">Laster …</p>
        ) : !lists.length ? (
          <p className="text-sm text-stone-500">
            Dere har ingen faste lister ennå. Lag f.eks. en liste med standardvarer, så kan dere legge dem i handlelisten med ett trykk.
          </p>
        ) : (
          <>
            {lists.length > 1 && (
              <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
                {lists.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className={`shrink-0 rounded-full px-3 py-2 text-sm font-medium ${chosen?.id === l.id ? "bg-brand-600 text-white" : "bg-fill text-stone-800"}`}
                    onClick={() => setChosenId(l.id)}
                  >
                    {listTitle(l)} <span className="opacity-70">{l.items.length}</span>
                  </button>
                ))}
              </div>
            )}
            {chosen ? (
              <ListToShop list={chosen} shopping={shopping} prefs={prefs} onAdd={onAdd} onRemove={onRemove} />
            ) : (
              <p className="text-sm text-stone-500">Velg en liste.</p>
            )}
          </>
        )}
        <Link href="/handleliste/lister" className="btn-secondary w-full">
          {lists.length ? "Rediger listene" : "Lag en liste"}
        </Link>
      </div>
    </Sheet>
  );
}
