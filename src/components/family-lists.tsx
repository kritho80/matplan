"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { ProductThumb } from "@/components/product-thumb";
import { loadFamilyLists, shoppingKeyOf, type FamilyListWithItems } from "@/lib/family-lists";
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

/** Varene på en liste med «+ Legg til» per vare og «Legg alle» øverst. */
export function ListToShop({
  list,
  inList,
  prefs,
  onAdd,
}: {
  list: FamilyListWithItems;
  /** Nøkler (shoppingKeyOf) for varer som allerede står i handlelisten */
  inList: Set<string>;
  prefs?: ProductPrefs;
  onAdd: (items: FamilyListItem[]) => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const missing = list.items.filter((i) => !inList.has(shoppingKeyOf(i, prefs)));

  async function add(items: FamilyListItem[]) {
    if (!items.length || busy) return;
    setBusy(true);
    try {
      await onAdd(items);
    } finally {
      setBusy(false);
    }
  }

  if (!list.items.length)
    return (
      <p className="text-sm text-stone-500">
        Listen er tom.{" "}
        <Link href={`/handleliste/lister/${list.id}`} className="font-medium text-brand-700">
          Legg til varer
        </Link>
      </p>
    );

  return (
    <div className="space-y-3">
      <button type="button" className="btn-primary w-full" disabled={!missing.length || busy} onClick={() => add(missing)}>
        {busy
          ? "Legger til …"
          : missing.length
            ? `🛒 Legg ${missing.length === list.items.length ? "alle" : `de ${missing.length} som mangler`} i handlelisten`
            : "✓ Alt står i handlelisten"}
      </button>
      <ul className="card divide-y divide-stone-100">
        {list.items.map((i) => {
          const there = inList.has(shoppingKeyOf(i, prefs));
          return (
            <li key={i.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left disabled:opacity-60"
                disabled={there || busy}
                onClick={() => add([i])}
              >
                {i.product ? <ProductThumb product={i.product} size={36} /> : <span className="w-9 text-center text-stone-400">•</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{i.name}</span>
                  {i.quantity && <span className="block truncate text-xs text-stone-500">{i.quantity}</span>}
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-medium ${there ? "bg-brand-50 text-brand-700" : "bg-brand-600 text-white"}`}
                >
                  {there ? "✓ I listen" : "+ Legg til"}
                </span>
              </button>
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
  inList,
  prefs,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  inList: Set<string>;
  prefs?: ProductPrefs;
  onAdd: (items: FamilyListItem[]) => Promise<void> | void;
}) {
  const { lists, loading } = useFamilyLists();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = lists.find((l) => l.id === chosenId) ?? (lists.length === 1 ? lists[0] : null);

  return (
    <Sheet open={open} onClose={onClose} title={chosen ? listTitle(chosen) : "📋 Faste lister"}>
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
                    className={`shrink-0 rounded-full px-3 py-2 text-sm font-medium ${chosen?.id === l.id ? "bg-brand-600 text-white" : "bg-stone-100 text-stone-700"}`}
                    onClick={() => setChosenId(l.id)}
                  >
                    {listTitle(l)} <span className="opacity-70">{l.items.length}</span>
                  </button>
                ))}
              </div>
            )}
            {chosen ? (
              <ListToShop list={chosen} inList={inList} prefs={prefs} onAdd={onAdd} />
            ) : (
              <p className="text-sm text-stone-500">Velg en liste.</p>
            )}
          </>
        )}
        <Link href="/handleliste/lister" className="btn-secondary block w-full text-center">
          {lists.length ? "Rediger listene" : "+ Lag en liste"}
        </Link>
      </div>
    </Sheet>
  );
}
