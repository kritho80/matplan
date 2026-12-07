"use client";

import { DishThumb } from "@/components/recipe-link-card";
import { RatingBadge, useRatings } from "@/components/star-rating";
import { summarize } from "@/lib/ratings";
import { hostOf } from "@/lib/link-preview";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dishEmoji } from "@/lib/dish-categories";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { DishSheet } from "@/components/dish-sheet";
import { isAppAdmin, loadDishes, loadSharedDishes, matchDish } from "@/lib/dishes";
import { DISH_KIND_LABEL, type Dish, type DishKind } from "@/lib/types";

type Filter = "all" | DishKind;
type Source = "mine" | "shared";

export default function DishesPage() {
  const { family } = useFamily();
  const { ratings } = useRatings();
  const [mine, setMine] = useState<Dish[]>([]);
  const [shared, setShared] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<Source>("mine");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<Dish | "new" | null>(null);
  const [admin, setAdmin] = useState(false);

  const load = useCallback(async () => {
    const [m, s] = await Promise.all([loadDishes(family.id), loadSharedDishes(family.id)]);
    setMine(m);
    setShared(s);
    setLoading(false);
  }, [family.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    isAppAdmin().then(setAdmin);
  }, [load]);

  const list = source === "mine" ? mine : shared;
  const shown = useMemo(
    () => list.filter((d) => (filter === "all" || d.kind === filter) && matchDish(d, query)),
    [list, filter, query],
  );

  return (
    <>
      <PageHeader
        title="Retter"
        subtitle={source === "mine" ? `${mine.length} retter i familiens bank` : `${shared.length} delte retter`}
        action={
          <button className="btn-primary px-4 py-2 text-sm" onClick={() => setEditing("new")}>
            + Ny rett
          </button>
        }
      />
      <div className="space-y-3 px-4 pt-3">
        <div className="grid grid-cols-2 rounded-xl bg-stone-200 p-1 text-sm font-medium">
          {(["mine", "shared"] as const).map((s) => (
            <button key={s} className={`rounded-lg py-2 ${source === s ? "bg-white shadow-sm" : "text-stone-600"}`} onClick={() => setSource(s)}>
              {s === "mine" ? "Mine retter" : "🌍 Fellesbanken"}
            </button>
          ))}
        </div>
        <input
          className="input"
          type="search"
          placeholder={source === "mine" ? "Søk i dine retter" : "Søk i fellesbanken"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex gap-2">
          {(["all", "recipe", "ready_meal"] as const).map((f) => (
            <button
              key={f}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${filter === f ? "bg-stone-900 text-white" : "bg-stone-200 text-stone-700"}`}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "Alle" : DISH_KIND_LABEL[f] + "er"}
            </button>
          ))}
        </div>

        {!loading && list.length === 0 && (
          <div className="card p-5 text-center text-sm text-stone-500">
            {source === "mine" ? (
              <>
                <p className="font-medium text-stone-700">Ingen retter ennå</p>
                <p className="mt-1">
                  Legg inn oppskrifter og ferdigretter dere lager ofte, eller hent fra fellesbanken. Da kan de velges rett i menyen, og ingrediensene havner
                  på handlelisten.
                </p>
              </>
            ) : (
              <>
                <p className="font-medium text-stone-700">Fellesbanken er tom</p>
                <p className="mt-1">Når familier deler retter, dukker de opp her. Huk av «Del i fellesbanken» på en rett for å bidra.</p>
              </>
            )}
          </div>
        )}

        <ul className="space-y-2 pb-4">
          {shown.map((d) => {
            const ingr = d.dish_ingredients ?? [];
            const alreadyCopied = source === "shared" && mine.some((m) => m.copied_from === d.id);
            return (
              <li key={d.id}>
                <button className="card flex w-full items-start gap-3 p-4 text-left active:bg-stone-50" onClick={() => setEditing(d)}>
                  <DishThumb
                    image={d.image_url}
                    url={d.url}
                    className="h-14 w-14 rounded-xl"
                    fallback={
                      <span
                        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-xl ${
                          d.kind === "ready_meal" ? "bg-amber-100" : "bg-brand-100"
                        }`}
                        aria-hidden
                      >
                        {dishEmoji(d.category, d.name, ingr.map((i) => i.name)) ?? (d.kind === "ready_meal" ? "📦" : "🍳")}
                      </span>
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {d.name}
                      {source === "mine" && d.visibility === "global" && <span className="ml-2 text-xs font-normal text-stone-400">🌍 Delt</span>}
                      {alreadyCopied && <span className="ml-2 text-xs font-normal text-brand-700">✓ Kopiert</span>}
                    </span>
                    <span className="block truncate text-sm text-stone-500">
                      <RatingBadge ratings={ratings} k={{ dishId: d.id, url: d.url }} />
                      {summarize(ratings, { dishId: d.id, url: d.url }).avg ? " · " : ""}
                      {d.link_only ? `⭐ Favoritt fra ${hostOf(d.url) ?? "lenke"}` : DISH_KIND_LABEL[d.kind]}
                      {d.minutes && ` · ⏱ ${d.minutes} min`}
                      {ingr.length > 0 && ` · ${ingr.length} varer`}
                      {d.times_used > 0 && ` · brukt ${d.times_used} ${d.times_used === 1 ? "gang" : "ganger"}`}
                    </span>
                    {ingr.length > 0 && <span className="mt-1 block truncate text-xs text-stone-400">{ingr.map((i) => i.name).join(", ")}</span>}
                  </span>
                </button>
              </li>
            );
          })}
          {!loading && list.length > 0 && shown.length === 0 && <p className="py-6 text-center text-stone-400">Ingen treff.</p>}
        </ul>
      </div>

      <DishSheet
        dish={editing}
        shared={editing !== null && editing !== "new" && editing.family_id !== family.id}
        canModerate={admin}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />
    </>
  );
}
