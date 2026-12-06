"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { DishSheet } from "@/components/dish-sheet";
import { loadDishes, matchDish } from "@/lib/dishes";
import { DISH_KIND_LABEL, type Dish, type DishKind } from "@/lib/types";

type Filter = "all" | DishKind;

export default function DishesPage() {
  const { family } = useFamily();
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<Dish | "new" | null>(null);

  const load = useCallback(async () => {
    setDishes(await loadDishes(family.id));
    setLoading(false);
  }, [family.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const shown = useMemo(
    () => dishes.filter((d) => (filter === "all" || d.kind === filter) && matchDish(d, query)),
    [dishes, filter, query],
  );

  return (
    <>
      <PageHeader
        title="Retter"
        subtitle={`${dishes.length} retter i banken`}
        action={
          <button className="btn-primary px-4 py-2 text-sm" onClick={() => setEditing("new")}>
            + Ny rett
          </button>
        }
      />
      <div className="space-y-3 px-4 pt-3">
        <input className="input" type="search" placeholder="Søk i retter" value={query} onChange={(e) => setQuery(e.target.value)} />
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

        {!loading && dishes.length === 0 && (
          <div className="card p-5 text-center text-sm text-stone-500">
            <p className="font-medium text-stone-700">Ingen retter ennå</p>
            <p className="mt-1">
              Legg inn oppskrifter og ferdigretter dere lager ofte, som Toro Lasagne eller taco. Da kan de velges rett i menyen, og ingrediensene havner på
              handlelisten.
            </p>
          </div>
        )}

        <ul className="space-y-2 pb-4">
          {shown.map((d) => {
            const ingr = d.dish_ingredients ?? [];
            return (
              <li key={d.id}>
                <button className="card flex w-full items-start gap-3 p-4 text-left active:bg-stone-50" onClick={() => setEditing(d)}>
                  <span
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg ${
                      d.kind === "ready_meal" ? "bg-amber-100" : "bg-brand-100"
                    }`}
                    aria-hidden
                  >
                    {d.kind === "ready_meal" ? "📦" : "🍳"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{d.name}</span>
                    <span className="block truncate text-sm text-stone-500">
                      {DISH_KIND_LABEL[d.kind]}
                      {ingr.length > 0 && ` · ${ingr.length} varer`}
                      {d.times_used > 0 && ` · brukt ${d.times_used} ${d.times_used === 1 ? "gang" : "ganger"}`}
                    </span>
                    {ingr.length > 0 && <span className="mt-1 block truncate text-xs text-stone-400">{ingr.map((i) => i.name).join(", ")}</span>}
                  </span>
                </button>
              </li>
            );
          })}
          {!loading && dishes.length > 0 && shown.length === 0 && <p className="py-6 text-center text-stone-400">Ingen treff.</p>}
        </ul>
      </div>

      <DishSheet
        dish={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />
    </>
  );
}
