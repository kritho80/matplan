"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { useRatings } from "@/components/star-rating";
import { DishThumb } from "@/components/recipe-link-card";
import { dishEmoji } from "@/lib/dish-categories";
import { formatAvg, summarize } from "@/lib/ratings";
import { hostOf } from "@/lib/link-preview";
import { fromISO, shortDate, toISO } from "@/lib/dates";

type PastMeal = {
  date: string;
  title: string;
  dish_id: string | null;
  recipe_url: string | null;
  dish: {
    name: string;
    image_url: string | null;
    category: string | null;
    url: string | null;
    link_only: boolean;
    family_id: string;
    copied_from: string | null;
  } | null;
};

export type HistoryRow = {
  key: string;
  title: string;
  dishId: string | null;
  url: string | null;
  image: string | null;
  category: string | null;
  linkOnly: boolean;
  /** Kilde: nettstedet (f.eks. matprat.no), «Egne oppskrifter», «Felles oppskrifter» eller «Annet» */
  source: string;
  count: number;
  last: string | null;
  avg: number | null;
  votes: number;
};

/** Middager som er laget (til og med i dag), gruppert per rett: antall ganger, sist laget og stjernesnitt. */
function useHistory() {
  const { family } = useFamily();
  const { ratings } = useRatings();
  const [meals, setMeals] = useState<PastMeal[] | null>(null);
  const [dishes, setDishes] = useState<
    {
      id: string;
      name: string;
      url: string | null;
      image_url: string | null;
      category: string | null;
      link_only: boolean;
      copied_from: string | null;
    }[]
  >([]);

  useEffect(() => {
    const supabase = getSupabase();
    const today = toISO(new Date());
    Promise.all([
      supabase
        .from("meal_entries")
        .select("date,title,dish_id,recipe_url,dish:dishes(name,image_url,category,url,link_only,family_id,copied_from)")
        .eq("family_id", family.id)
        .eq("meal_type", "dinner")
        .lte("date", today)
        .order("date", { ascending: false })
        .limit(2000),
      supabase
        .from("dishes")
        .select("id,name,url,image_url,category,link_only,copied_from")
        .eq("family_id", family.id),
    ]).then(([m, d]) => {
      setMeals((m.data as unknown as PastMeal[]) ?? []);
      setDishes(d.data ?? []);
    });
  }, [family.id]);

  const rows = useMemo(() => {
    if (!meals) return null;
    const map = new Map<string, HistoryRow>();
    for (const m of meals) {
      const key = m.dish_id ? `d:${m.dish_id}` : m.recipe_url ? `u:${m.recipe_url}` : `t:${m.title.trim().toLowerCase()}`;
      const r = map.get(key);
      if (r) {
        r.count++;
        continue;
      }
      map.set(key, {
        key,
        title: m.dish?.name ?? m.title,
        dishId: m.dish_id,
        url: m.recipe_url ?? m.dish?.url ?? null,
        image: m.dish?.image_url ?? null,
        category: m.dish?.category ?? null,
        linkOnly: m.dish?.link_only ?? false,
        source: sourceOf({
          url: m.recipe_url ?? m.dish?.url ?? null,
          hasDish: !!m.dish_id,
          linkOnly: m.dish?.link_only ?? false,
          shared: !!m.dish && (m.dish.family_id !== family.id || !!m.dish.copied_from),
        }),
        count: 1,
        last: m.date,
        avg: null,
        votes: 0,
      });
    }
    // Retter i banken som har stjerner, men ikke er laget ennå
    for (const d of dishes) {
      if (map.has(`d:${d.id}`)) continue;
      if (!d.link_only && !summarize(ratings, { dishId: d.id, url: d.url }).count) continue;
      map.set(`d:${d.id}`, {
        key: `d:${d.id}`,
        title: d.name,
        dishId: d.id,
        url: d.url,
        image: d.image_url,
        category: d.category,
        linkOnly: d.link_only,
        source: sourceOf({ url: d.url, hasDish: true, linkOnly: d.link_only, shared: !!d.copied_from }),
        count: 0,
        last: null,
        avg: null,
        votes: 0,
      });
    }
    return [...map.values()].map((r) => {
      const s = summarize(ratings, { dishId: r.dishId, url: r.url });
      return { ...r, avg: s.avg, votes: s.count };
    });
  }, [meals, dishes, ratings, family.id]);

  return { rows };
}

/** Hvor retten kommer fra. */
function sourceOf({
  url,
  hasDish,
  linkOnly,
  shared,
}: {
  url: string | null;
  hasDish: boolean;
  linkOnly: boolean;
  shared: boolean;
}): string {
  if (hasDish && shared) return "Felles oppskrifter";
  if (hasDish && !linkOnly) return "Egne oppskrifter";
  return hostOf(url) ?? (hasDish ? "Egne oppskrifter" : "Annet");
}

const SOURCE_STYLE: Record<string, string> = {
  "Egne oppskrifter": "bg-brand-50 text-brand-800",
  "Felles oppskrifter": "bg-indigo-50 text-indigo-700",
  Annet: "bg-stone-100 text-stone-600",
};

function lastLabel(last: string | null) {
  if (!last) return "Ikke laget ennå";
  const days = Math.round((fromISO(toISO(new Date())).getTime() - fromISO(last).getTime()) / 86400000);
  if (days === 0) return "Laget i dag";
  if (days === 1) return "Laget i går";
  if (days < 14) return `Sist ${days} dager siden`;
  return `Sist ${shortDate(fromISO(last))}${fromISO(last).getFullYear() !== new Date().getFullYear() ? ` ${fromISO(last).getFullYear()}` : ""}`;
}

function Row({ r }: { r: HistoryRow }) {
  const emoji = dishEmoji(r.category, r.title) ?? "🍽️";
  const body = (
    <>
      <DishThumb
        image={r.image}
        url={r.url}
        className="h-12 w-12 rounded-xl"
        fallback={
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-xl" aria-hidden>
            {emoji}
          </span>
        }
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{r.title}</span>
        <span
          className={`mt-0.5 inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-medium ${
            SOURCE_STYLE[r.source] ?? "bg-amber-50 text-amber-800"
          }`}
        >
          {SOURCE_STYLE[r.source] ? r.source : `🔗 ${r.source}`}
        </span>
        <span className="block truncate text-xs text-stone-500">
          {[
            r.count ? `${r.count} ${r.count === 1 ? "gang" : "ganger"}` : null,
            lastLabel(r.last),
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <span className="shrink-0 text-right text-sm">
        {r.avg !== null ? (
          <span className="font-semibold text-amber-600">★ {formatAvg(r.avg)}</span>
        ) : (
          <span className="text-stone-300">★ –</span>
        )}
        {r.votes > 0 && <span className="block text-[11px] text-stone-400">{r.votes} stemmer</span>}
      </span>
    </>
  );
  return r.url ? (
    <a href={r.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 active:bg-stone-50">
      {body}
    </a>
  ) : (
    <div className="flex items-center gap-3 px-4 py-3">{body}</div>
  );
}

/** Favoritter: retter med snitt 4 eller mer, og favoritter lagret fra lenke. */
export function FavoritesTab() {
  const { rows } = useHistory();
  if (!rows) return <p className="py-8 text-center text-stone-400">Laster …</p>;
  const favs = rows
    .filter((r) => (r.avg !== null && r.avg >= 4) || r.linkOnly)
    .sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0) || b.count - a.count);
  if (!favs.length)
    return (
      <p className="card p-4 text-sm text-stone-500">
        Ingen favoritter ennå. Gi middagene stjerner (4–5 ★), eller lagre oppskrifter fra lenker som favoritt, så dukker
        de opp her.
      </p>
    );
  return (
    <ul className="card divide-y divide-stone-100">
      {favs.map((r) => (
        <li key={r.key}>
          <Row r={r} />
        </li>
      ))}
    </ul>
  );
}

type Sort = "last" | "count" | "stars";

/** Historikk: alle middager som er laget, med antall ganger, sist laget og stjerner. */
export function HistoryTab() {
  const { rows } = useHistory();
  const [sort, setSort] = useState<Sort>("last");
  if (!rows) return <p className="py-8 text-center text-stone-400">Laster …</p>;
  const made = rows.filter((r) => r.count > 0);
  const sorted = [...made].sort((a, b) =>
    sort === "count"
      ? b.count - a.count || (b.last ?? "").localeCompare(a.last ?? "")
      : sort === "stars"
        ? (b.avg ?? 0) - (a.avg ?? 0) || b.count - a.count
        : (b.last ?? "").localeCompare(a.last ?? ""),
  );
  const total = made.reduce((n, r) => n + r.count, 0);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 rounded-xl bg-stone-200 p-1 text-sm font-medium">
        {(
          [
            ["last", "Sist laget"],
            ["count", "Mest laget"],
            ["stars", "Best likt"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`min-h-9 rounded-lg ${sort === k ? "bg-white shadow-sm" : "text-stone-600"}`}
            onClick={() => setSort(k)}
          >
            {label}
          </button>
        ))}
      </div>
      {sorted.length ? (
        <>
          <p className="text-xs text-stone-500">
            {total} middager, {made.length} ulike retter
          </p>
          <ul className="card divide-y divide-stone-100">
            {sorted.map((r) => (
              <li key={r.key}>
                <Row r={r} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="card p-4 text-sm text-stone-500">Ingen middager er laget ennå.</p>
      )}
    </div>
  );
}
