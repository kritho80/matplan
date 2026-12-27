"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useFamily } from "@/components/family-provider";
import { PageHeader, PrevNext } from "@/components/page-header";
import { WeekSyncPanel, useWeekData } from "@/components/week-sync";
import { Icon } from "@/components/icon";
import { computeWeek, type WeekMeal } from "@/lib/week-sync";
import { weekNeeds } from "@/lib/week-plan";
import { dishEmoji } from "@/lib/dish-categories";
import { getSupabase } from "@/lib/supabase/client";
import type { DayNote } from "@/lib/types";
import {
  WEEKDAYS,
  addDays,
  fromISO,
  isoWeek,
  startOfWeek,
  toISO,
  weekRangeLabel,
} from "@/lib/dates";

const WEEKS_BACK = 4;
const WEEKS_AHEAD = 12;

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
  const [active, setActive] = useState(WEEKS_BACK);
  const scroller = useRef<HTMLDivElement>(null);

  const from = toISO(weeks[0]);
  const to = toISO(addDays(weeks[weeks.length - 1], 6));

  const { data, reload } = useWeekData(from, to);
  const meals = useMemo(() => data?.meals ?? [], [data]);
  const loading = !data;
  const [notes, setNotes] = useState<DayNote[]>([]);
  useEffect(() => {
    (async () => {
      const { data } = await getSupabase()
        .from("day_notes")
        .select("*")
        .eq("family_id", family.id)
        .gte("date", from)
        .lte("date", to);
      setNotes((data as DayNote[]) ?? []);
    })();
  }, [family.id, from, to]);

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
      <PageHeader
        title="Meny"
        subtitle={family.name}
        action={
          <div className="flex items-center gap-1">
            {active !== WEEKS_BACK && (
              <button type="button" className="btn-ghost whitespace-nowrap text-brand-700" onClick={() => go(WEEKS_BACK - active)}>
                Denne uken
              </button>
            )}
            <PrevNext
              onPrev={() => go(-1)}
              onNext={() => go(1)}
              prevLabel="Forrige uke"
              nextLabel="Neste uke"
              prevDisabled={active === 0}
              nextDisabled={active === weeks.length - 1}
            />
          </div>
        }
      />

      <div
        ref={scroller}
        onScroll={onScroll}
        className={`flex snap-x snap-mandatory gap-3 overflow-x-auto px-[7.5%] pt-3 pb-6 [scrollbar-width:none] ${loading ? "opacity-60" : ""}`}
      >
        {weeks.map((monday, wi) => {
          const iso = toISO(monday);
          const days = WEEKDAYS.map((name, i) => {
            const d = toISO(addDays(monday, i));
            return { name, iso: d, meals: byDate.get(d) ?? [], note: notes.find((n) => n.date === d) };
          });
          const planned = days.filter((d) => d.meals.length).length;
          const needed = 7 - days.filter((d) => d.note?.no_dinner && !d.meals.length).length;
          const offset = wi - WEEKS_BACK;
          const badge =
            offset === 0
              ? "Denne uken"
              : offset === 1
                ? "Neste uke"
                : offset === -1
                  ? "Forrige uke"
                  : null;
          const open = weekNeeds(monday, days.flatMap((d) => d.meals), notes, today).open.length;
          const past = toISO(addDays(monday, 6)) < today;
          return (
            <section key={iso} className="w-[85%] shrink-0 snap-center">
              <Link
                href={`/meny/${iso}`}
                className={`card block p-5 active:bg-stone-100 ${past ? "opacity-70" : ""}`}
              >
                <div className="flex items-end justify-between gap-3">
                  <div
                    className="text-[4.5rem] leading-[0.8] font-bold tracking-[-0.05em] tabular-nums"
                    aria-label={`Uke ${isoWeek(monday)}`}
                  >
                    {isoWeek(monday)}
                  </div>
                  <div className="text-right leading-snug">
                    <div className={`font-semibold ${offset === 0 ? "text-brand-700" : ""}`}>
                      {badge ?? `Uke ${isoWeek(monday)}`}
                    </div>
                    <div className="text-sm text-stone-500">{weekRangeLabel(monday)}</div>
                  </div>
                </div>

                <ul className="mt-5 space-y-1.5">
                  {days.map((d) => (
                    <li key={d.iso} className="flex min-h-9 items-center gap-3">
                      <DayBadge name={d.name} iso={d.iso} today={d.iso === today} planned={d.meals.length > 0} />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span
                          className={`block truncate ${d.meals.length ? "" : d.note?.no_dinner ? "text-stone-500" : "text-stone-400"}`}
                        >
                          {d.meals.length
                            ? d.meals
                                .map((m) => `${dishEmoji(m.dish?.category, m.title) ?? ""} ${m.title}`.trim())
                                .join(", ")
                            : d.note?.no_dinner
                              ? d.note.note || "Ingen middag"
                              : "Ledig"}
                        </span>
                        {d.note?.note && (d.meals.length > 0 || !d.note.no_dinner) && (
                          <span className="block truncate text-xs text-amber-800">{d.note.note}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm text-stone-500">
                  {planned} av {needed} middager planlagt
                </p>
              </Link>
              {data && (
                <div className="mt-3">
                  <WeekSyncPanel
                    weekStart={iso}
                    sync={computeWeek(
                      days.flatMap((d) => d.meals),
                      data.ingredients,
                      data.items,
                      data.ordered[iso] ?? null,
                      data.prefs,
                    )}
                    onDone={reload}
                  />
                </div>
              )}
              {data && open > 0 && (
                <div className="mt-3">
                  <Link href={`/meny/${iso}/planlegg`} className="btn-tinted flex w-full">
                    <Icon name="sparkles" size={18} /> Planlegg med AI
                  </Link>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

/** Ukedag og dato. I dag er en fylt grønn sirkel, som i Kalender. */
function DayBadge({ name, iso, today, planned }: { name: string; iso: string; today: boolean; planned: boolean }) {
  return (
    <span className="flex w-[3.75rem] shrink-0 items-center gap-1.5">
      <span className={`w-7 text-sm ${today ? "font-semibold text-brand-700" : "text-stone-500"}`}>{name.slice(0, 3)}</span>
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full text-[0.9375rem] font-semibold tabular-nums ${
          today ? "bg-brand-600 text-white" : planned ? "" : "text-stone-400"
        }`}
      >
        {fromISO(iso).getDate()}
      </span>
    </span>
  );
}
