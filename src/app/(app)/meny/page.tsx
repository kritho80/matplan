"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import {
  WEEKDAYS,
  addDays,
  isoWeek,
  startOfWeek,
  toISO,
  weekRangeLabel,
} from "@/lib/dates";
import type { MealEntry } from "@/lib/types";
import { dishEmoji } from "@/lib/dish-categories";

const WEEKS_BACK = 4;
const WEEKS_AHEAD = 12;

type WeekMeal = Pick<MealEntry, "id" | "date" | "title"> & {
  dish?: { category: string | null } | null;
};

/** Ukeoversikt: ett panel per uke. Trykk på et panel for å se mandag–søndag. */
export default function WeeksPage() {
  const { family } = useFamily();
  const thisMonday = useMemo(() => startOfWeek(new Date()), []);
  const weeks = useMemo(
    () =>
      Array.from({ length: WEEKS_BACK + WEEKS_AHEAD + 1 }, (_, i) =>
        addDays(thisMonday, (i - WEEKS_BACK) * 7),
      ),
    [thisMonday],
  );
  const [meals, setMeals] = useState<WeekMeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(WEEKS_BACK);
  const [soon, setSoon] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const from = toISO(weeks[0]);
  const to = toISO(addDays(weeks[weeks.length - 1], 6));

  const load = useCallback(async () => {
    const { data } = await getSupabase()
      .from("meal_entries")
      .select("id,date,title,dish:dishes(category)")
      .eq("family_id", family.id)
      .eq("meal_type", "dinner")
      .gte("date", from)
      .lte("date", to)
      .order("created_at");
    setMeals((data as WeekMeal[]) ?? []);
    setLoading(false);
  }, [family.id, from, to]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    const supabase = getSupabase();
    const channel = supabase
      .channel(`weeks:${family.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "meal_entries",
          filter: `family_id=eq.${family.id}`,
        },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [family.id, load]);

  // Start på denne uken
  useEffect(() => {
    const el = scroller.current?.children[WEEKS_BACK] as
      | HTMLElement
      | undefined;
    el?.scrollIntoView({ inline: "center", block: "nearest" });
  }, []);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const panel = el.children[0] as HTMLElement | undefined;
    if (!panel) return;
    const step = panel.offsetWidth + 12;
    const i = Math.round(el.scrollLeft / step);
    if (i !== active) setActive(Math.max(0, Math.min(weeks.length - 1, i)));
  }

  function go(delta: number) {
    const i = Math.max(0, Math.min(weeks.length - 1, active + delta));
    const el = scroller.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }

  const byDate = useMemo(() => {
    const map = new Map<string, WeekMeal[]>();
    for (const m of meals) map.set(m.date, [...(map.get(m.date) ?? []), m]);
    return map;
  }, [meals]);

  const today = toISO(new Date());

  return (
    <>
      <PageHeader title="Meny" subtitle={family.name} />
      <div className="flex items-center justify-between px-2 pt-3">
        <button
          className="btn-ghost text-lg"
          onClick={() => go(-1)}
          disabled={active === 0}
          aria-label="Forrige uke"
        >
          ‹
        </button>
        <button
          className="text-sm font-medium text-brand-700"
          onClick={() => go(WEEKS_BACK - active)}
        >
          {active === WEEKS_BACK ? "Denne uken" : "Til denne uken"}
        </button>
        <button
          className="btn-ghost text-lg"
          onClick={() => go(1)}
          disabled={active === weeks.length - 1}
          aria-label="Neste uke"
        >
          ›
        </button>
      </div>

      <div
        ref={scroller}
        onScroll={onScroll}
        className={`flex snap-x snap-mandatory gap-3 overflow-x-auto px-[7.5%] pt-2 pb-6 [scrollbar-width:none] ${loading ? "opacity-60" : ""}`}
      >
        {weeks.map((monday, wi) => {
          const iso = toISO(monday);
          const days = WEEKDAYS.map((name, i) => {
            const d = toISO(addDays(monday, i));
            return { name, iso: d, meals: byDate.get(d) ?? [] };
          });
          const planned = days.filter((d) => d.meals.length).length;
          const offset = wi - WEEKS_BACK;
          const badge =
            offset === 0
              ? "Denne uken"
              : offset === 1
                ? "Neste uke"
                : offset === -1
                  ? "Forrige uke"
                  : null;
          const past = toISO(addDays(monday, 6)) < today;
          return (
            <section key={iso} className="w-[85%] shrink-0 snap-center">
              <Link
                href={`/meny/${iso}`}
                className={`card block p-5 active:bg-stone-50 ${offset === 0 ? "border-brand-500 ring-1 ring-brand-500" : ""} ${past ? "opacity-70" : ""}`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-sm font-medium tracking-wide text-stone-500 uppercase">
                      Uke
                    </div>
                    <div className="text-6xl leading-none font-bold tabular-nums">
                      {isoWeek(monday)}
                    </div>
                  </div>
                  <div className="text-right">
                    {badge && (
                      <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-700">
                        {badge}
                      </span>
                    )}
                    <div className="mt-1 text-sm text-stone-500">
                      {weekRangeLabel(monday)}
                    </div>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="mb-1.5 flex items-baseline justify-between text-sm">
                    <span className="font-semibold">
                      {planned} av 7 middager planlagt
                    </span>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {days.map((d) => (
                      <div key={d.iso} className="text-center">
                        <div
                          className={`h-2 rounded-full ${d.meals.length ? "bg-brand-600" : "bg-stone-200"}`}
                        />
                        <div
                          className={`mt-1 text-[11px] ${d.iso === today ? "font-bold text-brand-700" : "text-stone-400"}`}
                        >
                          {d.name.slice(0, 2)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <ul className="mt-4 space-y-1 text-sm">
                  {days.map((d) => (
                    <li key={d.iso} className="flex gap-3">
                      <span className="w-8 shrink-0 text-stone-400">
                        {d.name.slice(0, 3)}
                      </span>
                      <span
                        className={`min-w-0 truncate ${d.meals.length ? "text-stone-800" : "text-stone-300"}`}
                      >
                        {d.meals.length
                          ? d.meals
                              .map((m) =>
                                `${dishEmoji(m.dish?.category, m.title) ?? ""} ${m.title}`.trim(),
                              )
                              .join(", ")
                          : "–"}
                      </span>
                    </li>
                  ))}
                </ul>
              </Link>
              {!past && planned < 7 && (
                <>
                  <button
                    type="button"
                    className="btn-primary mt-3 flex w-full items-center justify-center gap-2"
                    onClick={() => setSoon(soon === iso ? null : iso)}
                  >
                    ✨ Lag ukesforslag
                  </button>
                  {soon === iso && (
                    <p className="mt-2 rounded-xl bg-brand-50 px-3 py-2 text-center text-sm text-brand-800">
                      Kommer snart! Da lager Matplan et forslag til uken ut fra
                      allergier, preferanser og rettene deres.
                    </p>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
