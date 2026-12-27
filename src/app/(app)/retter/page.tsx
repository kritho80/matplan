"use client";

import { Icon } from "@/components/icon";
import { Segmented } from "@/components/segmented";
import { DishThumb } from "@/components/recipe-link-card";
import { RatingBadge, useRatings } from "@/components/star-rating";
import { summarize } from "@/lib/ratings";
import { hostOf } from "@/lib/link-preview";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dishEmoji } from "@/lib/dish-categories";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { DishSheet } from "@/components/dish-sheet";
import { HeartButton, useDishFavorites } from "@/components/dish-favorites";
import { isAppAdmin, loadDishes, loadSharedDishes, matchDish } from "@/lib/dishes";
import { DISH_KIND_LABEL, type Dish, type DishKind } from "@/lib/types";

type Filter = "all" | DishKind;
type Source = "mine" | "favorites" | "shared";

export default function DishesPage() {
  const { family } = useFamily();
  const { ratings } = useRatings();
  const fav = useDishFavorites();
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

  const list = source === "mine" ? mine : source === "favorites" ? fav.favorites : shared;
  const shown = useMemo(
    () => list.filter((d) => (filter === "all" || d.kind === filter) && matchDish(d, query)),
    [list, filter, query],
  );

  return (
    <>
      <PageHeader
        title="Retter"
        subtitle={
          source === "mine"
            ? `${mine.length} retter i familiens bank`
            : source === "favorites"
              ? `${fav.favorites.length} husket i forslagsbanken`
              : `${shared.length} delte retter`
        }
        action={
          <button className="btn-primary px-4 py-2 text-sm whitespace-nowrap" onClick={() => setEditing("new")}>
            <Icon name="plus" size={18} /> Ny rett
          </button>
        }
      />
      <div className="space-y-3 px-4 pt-3">
        <Segmented
          options={[
            ["mine", "Mine retter"],
            ["favorites", "Forslag"],
            ["shared", "Felles"],
          ]}
          value={source}
          onChange={setSource}
        />
        <div className="relative">
          <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-stone-500" />
          <input
          className="input input-search pl-10"
          type="search"
          placeholder={source === "mine" ? "Søk i dine retter" : source === "favorites" ? "Søk i forslagsbanken" : "Søk i fellesbanken"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          {(["all", "recipe", "ready_meal"] as const).map((f) => (
            <button
              key={f}
              className={`min-h-11 rounded-full px-4 text-sm font-medium ${filter === f ? "bg-stone-900 text-white" : "bg-fill text-stone-800"}`}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "Alle" : DISH_KIND_LABEL[f] + "er"}
            </button>
          ))}
        </div>

        {(source === "favorites" ? fav.loaded : !loading) && list.length === 0 && (
          <div className="card p-5 text-center text-sm text-stone-500">
            {source === "favorites" ? (
              <>
                <p className="font-medium text-stone-700">Forslagsbanken er tom</p>
                <p className="mt-1">
                  Trykk på hjertet på en rett, eller «Husk denne» på en middag eller et forslag fra AI. Da havner den her, og dukker opp som hurtigvalg når dere legger
                  til en middag.
                </p>
              </>
            ) : source === "mine" ? (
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
            const alreadyCopied = d.family_id !== family.id && mine.some((m) => m.copied_from === d.id);
            const own = d.family_id === family.id;
            return (
              <li key={d.id} className="card flex items-start overflow-hidden">
                <button className="flex min-w-0 flex-1 items-start gap-3 p-4 pr-1 text-left active:bg-stone-50" onClick={() => setEditing(d)}>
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
                    <span className="block text-[1.0625rem] leading-snug font-semibold">
                      {d.name}
                      {own && d.visibility === "global" && <span className="ml-2 text-xs font-normal text-stone-400">Delt</span>}
                      {!own && source === "favorites" && <span className="ml-2 text-xs font-normal text-stone-400">Fellesbanken</span>}
                      {alreadyCopied && <span className="ml-2 text-xs font-normal text-brand-700">Kopiert</span>}
                    </span>
                    <span className="block truncate text-sm text-stone-500">
                      <RatingBadge ratings={ratings} k={{ dishId: d.id, url: d.url }} />
                      {summarize(ratings, { dishId: d.id, url: d.url }).avg ? " · " : ""}
                      {d.link_only ? `Fra ${hostOf(d.url) ?? "lenke"}` : DISH_KIND_LABEL[d.kind]}
                      {d.minutes && ` · ${d.minutes} min`}
                      {ingr.length > 0 && ` · ${ingr.length} varer`}
                      {d.times_used > 0 && ` · brukt ${d.times_used} ${d.times_used === 1 ? "gang" : "ganger"}`}
                    </span>
                    {ingr.length > 0 && <span className="mt-1 block truncate text-xs text-stone-400">{ingr.map((i) => i.name).join(", ")}</span>}
                  </span>
                </button>
                <HeartButton
                  on={fav.isFavorite(d.id)}
                  onToggle={() => fav.toggle(d, !fav.isFavorite(d.id))}
                  label={d.name}
                  className="mt-2 mr-1 h-11 w-11"
                />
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
          fav.reload();
        }}
      />
    </>
  );
}
