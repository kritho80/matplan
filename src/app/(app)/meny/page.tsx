"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { MealSheet } from "@/components/meal-sheet";
import { WEEKDAYS, addDays, isoWeek, startOfWeek, toISO, weekRangeLabel, shortDate } from "@/lib/dates";
import type { MealEntry } from "@/lib/types";

export default function MenuPage() {
  const { family } = useFamily();
  const [monday, setMonday] = useState(() => startOfWeek(new Date()));
  const [meals, setMeals] = useState<MealEntry[]>([]);
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{ date: string; meal: MealEntry | null } | null>(null);

  const from = toISO(monday);
  const to = toISO(addDays(monday, 6));
  const today = toISO(new Date());

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const { data } = await supabase
      .from("meal_entries")
      .select("*, dish:dishes(image_url)")
      .eq("family_id", family.id)
      .eq("meal_type", "dinner")
      .gte("date", from)
      .lte("date", to)
      .order("created_at");
    const list = (data as MealEntry[]) ?? [];
    setMeals(list);
    if (list.length) {
      const { data: items } = await supabase
        .from("shopping_items")
        .select("meal_entry_id")
        .in(
          "meal_entry_id",
          list.map((m) => m.id),
        );
      const counts: Record<string, number> = {};
      for (const i of (items as { meal_entry_id: string }[]) ?? []) counts[i.meal_entry_id] = (counts[i.meal_entry_id] ?? 0) + 1;
      setItemCounts(counts);
    } else setItemCounts({});
    setLoading(false);
  }, [family.id, from, to]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    const supabase = getSupabase();
    const channel = supabase
      .channel(`meals:${family.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "meal_entries", filter: `family_id=eq.${family.id}` }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [family.id, load]);

  const days = useMemo(
    () =>
      WEEKDAYS.map((name, i) => {
        const d = addDays(monday, i);
        const iso = toISO(d);
        return { name, date: d, iso, meals: meals.filter((m) => m.date === iso) };
      }),
    [monday, meals],
  );

  const planned = days.filter((d) => d.meals.length > 0).length;
  const isThisWeek = toISO(startOfWeek(new Date())) === from;

  return (
    <>
      <PageHeader title="Meny" subtitle={family.name} />
      <div className="flex items-center justify-between px-2 py-3">
        <button className="btn-ghost text-lg" onClick={() => setMonday(addDays(monday, -7))} aria-label="Forrige uke">
          ‹
        </button>
        <button className="text-center" onClick={() => setMonday(startOfWeek(new Date()))}>
          <div className="font-semibold">
            Uke {isoWeek(monday)}
            {isThisWeek && <span className="ml-2 rounded-full bg-brand-100 px-2 py-0.5 text-xs text-brand-700">denne uken</span>}
          </div>
          <div className="text-sm text-stone-500">
            {weekRangeLabel(monday)} · {planned} av 7 middager
          </div>
        </button>
        <button className="btn-ghost text-lg" onClick={() => setMonday(addDays(monday, 7))} aria-label="Neste uke">
          ›
        </button>
      </div>

      <ul className={`space-y-2 px-4 ${loading ? "opacity-50" : ""}`}>
        {days.map((day) => {
          const isToday = day.iso === today;
          const past = day.iso < today;
          return (
            <li key={day.iso} className={`card overflow-hidden ${isToday ? "border-brand-500 ring-1 ring-brand-500" : ""}`}>
              <div className="flex items-baseline justify-between px-4 pt-3">
                <span className={`text-sm font-semibold ${past ? "text-stone-400" : "text-stone-700"}`}>
                  {day.name} {isToday && <span className="text-brand-700">· i dag</span>}
                </span>
                <span className="text-xs text-stone-400">{shortDate(day.date)}</span>
              </div>
              {day.meals.map((meal) => (
                <button
                  key={meal.id}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-stone-50"
                  onClick={() => setEditing({ date: day.iso, meal })}
                >
                  {meal.dish?.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={meal.dish.image_url}
                      alt=""
                      className={`h-12 w-12 shrink-0 rounded-lg object-cover ${past ? "opacity-60" : ""}`}
                      loading="lazy"
                    />
                  )}
                  <span className={`min-w-0 flex-1 text-base font-medium ${past ? "text-stone-500" : ""}`}>{meal.title}</span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-stone-500">
                    {meal.recipe_url && <span title="Har oppskrift">📖</span>}
                    {itemCounts[meal.id] ? <span className="chip py-0.5">{itemCounts[meal.id]} varer</span> : null}
                  </span>
                </button>
              ))}
              {day.meals.length === 0 && (
                <button
                  className="w-full px-4 py-3 text-left text-stone-400 active:bg-stone-50"
                  onClick={() => setEditing({ date: day.iso, meal: null })}
                >
                  + Legg til middag
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <MealSheet
        open={!!editing}
        date={editing?.date ?? from}
        meal={editing?.meal ?? null}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />
    </>
  );
}
