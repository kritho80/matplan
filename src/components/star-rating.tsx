"use client";

import { Icon } from "@/components/icon";
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { formatAvg, loadRatings, setRating, summarize, type RatingKey } from "@/lib/ratings";
import type { DishRating } from "@/lib/types";

/** Alle stjernene i familien, oppdatert i sanntid. */
export function useRatings() {
  const { family } = useFamily();
  const [ratings, setRatings] = useState<DishRating[]>([]);
  const reload = useCallback(() => {
    loadRatings(family.id).then(setRatings);
  }, [family.id]);
  useEffect(() => {
    reload();
    const supabase = getSupabase();
    const channel = supabase
      .channel(`ratings:${family.id}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dish_ratings", filter: `family_id=eq.${family.id}` },
        () => reload(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [family.id, reload]);
  return { ratings, reload };
}

/** Liten «★ 4,3» til lister. */
export function RatingBadge({ ratings, k }: { ratings: DishRating[]; k: RatingKey }) {
  const s = summarize(ratings, k);
  if (!s.avg) return null;
  return (
    <span className="whitespace-nowrap text-amber-600" title={`${s.count} har gitt stjerner`}>
      ★ {formatAvg(s.avg)}
    </span>
  );
}

/** Stjerner 1–5: trykk for å gi dine, trykk på samme igjen for å fjerne. Viser snittet for familien. */
export function StarRating({ k }: { k: RatingKey }) {
  const { family, me, members } = useFamily();
  const { ratings, reload } = useRatings();
  const [error, setError] = useState<string | null>(null);
  const s = summarize(ratings, k, me.id);
  const [pending, setPending] = useState<number | null | undefined>(undefined);
  const mine = pending !== undefined ? pending : s.mine;

  async function rate(n: number) {
    const value = mine === n ? null : n;
    setPending(value);
    setError(null);
    const err = await setRating(family.id, me.id, k, value);
    if (err) setError(err);
    reload();
    setPending(undefined);
  }

  const others = Object.entries(s.byMember)
    .filter(([id]) => id !== me.id)
    .map(([id, r]) => `${members.find((m) => m.id === id)?.display_name ?? "Ukjent"} ${r}`);

  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="flex" role="radiogroup" aria-label="Dine stjerner">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={mine === n}
              aria-label={`${n} av 5 stjerner`}
              className={`flex h-11 w-9 items-center justify-center text-2xl ${mine && n <= mine ? "text-amber-500" : "text-stone-300"}`}
              onClick={() => rate(n)}
            >
              <Icon name="star" size={28} filled={!!mine && n <= mine} />
            </button>
          ))}
        </div>
        <span className="text-sm text-stone-500">
          {s.avg ? `Snitt ${formatAvg(s.avg)} (${s.count})` : "Ingen stjerner ennå"}
        </span>
      </div>
      {others.length > 0 && <p className="text-xs text-stone-500">{others.join(" · ")}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
