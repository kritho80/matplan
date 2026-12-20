"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { MealSheet } from "@/components/meal-sheet";
import { Sheet } from "@/components/sheet";
import { dishEmoji } from "@/lib/dish-categories";
import { WeekSyncPanel, useWeekData } from "@/components/week-sync";
import { AiPlanButton, dayPrompt, weekPrompt } from "@/components/ai-plan";
import { computeWeek } from "@/lib/week-sync";
import {
  WEEKDAYS,
  addDays,
  fromISO,
  isoWeek,
  startOfWeek,
  toISO,
  weekRangeLabel,
  shortDate,
} from "@/lib/dates";
import type { DayNote, MealEntry, MealSuggestion } from "@/lib/types";
import { DayNoteSheet } from "@/components/day-note-sheet";
import { DaySuggestions } from "@/components/meal-suggestions";
import { DishThumb } from "@/components/recipe-link-card";
import { RatingBadge, useRatings } from "@/components/star-rating";
import { hostOf } from "@/lib/link-preview";

export default function WeekPage() {
  return (
    <Suspense>
      <WeekPageInner />
    </Suspense>
  );
}

function WeekPageInner() {
  const { family, me } = useFamily();
  const { ratings } = useRatings();
  const router = useRouter();
  const { uke } = useParams<{ uke: string }>();
  const monday = useMemo(
    () =>
      startOfWeek(/^\d{4}-\d{2}-\d{2}$/.test(uke) ? fromISO(uke) : new Date()),
    [uke],
  );
  const setMonday = (d: Date) =>
    router.replace(`/meny/${toISO(startOfWeek(d))}`);
  const [meals, setMeals] = useState<MealEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<{
    date: string;
    meal: MealEntry | null;
  } | null>(null);
  // Flytting: middagen som flyttes, og eventuell dag som må byttes
  const [moving, setMoving] = useState<MealEntry | null>(null);
  const [swapWith, setSwapWith] = useState<{
    iso: string;
    meals: MealEntry[];
  } | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<MealSuggestion[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [dayNotes, setDayNotes] = useState<DayNote[]>([]);
  const [noteDate, setNoteDate] = useState<string | null>(null);

  const from = toISO(monday);
  const to = toISO(addDays(monday, 6));
  const today = toISO(new Date());
  const { data: weekData, reload: reloadWeek } = useWeekData(from, to);
  const itemCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const i of weekData?.ingredients ?? [])
      counts[i.meal_entry_id] = (counts[i.meal_entry_id] ?? 0) + 1;
    return counts;
  }, [weekData]);
  const sync = useMemo(
    () =>
      weekData
        ? computeWeek(
            weekData.meals,
            weekData.ingredients,
            weekData.items,
            weekData.ordered[from] ?? null,
            weekData.prefs,
          )
        : null,
    [weekData, from],
  );

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const { data } = await supabase
      .from("meal_entries")
      .select("*, dish:dishes(image_url,category)")
      .eq("family_id", family.id)
      .eq("meal_type", "dinner")
      .gte("date", from)
      .lte("date", to)
      .order("created_at");
    setMeals((data as MealEntry[]) ?? []);
    const { data: sug } = await supabase
      .from("meal_suggestions")
      .select("*")
      .eq("family_id", family.id)
      .gte("date", from)
      .lte("date", to)
      .order("position");
    setSuggestions((sug as MealSuggestion[]) ?? []);
    const { data: notes } = await supabase
      .from("day_notes")
      .select("*")
      .eq("family_id", family.id)
      .gte("date", from)
      .lte("date", to);
    setDayNotes((notes as DayNote[]) ?? []);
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
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "meal_suggestions",
          filter: `family_id=eq.${family.id}`,
        },
        () => load(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "day_notes",
          filter: `family_id=eq.${family.id}`,
        },
        () => load(),
      )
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
        return {
          name,
          date: d,
          iso,
          meals: meals.filter((m) => m.date === iso),
          suggestions: suggestions.filter((s) => s.date === iso),
          note: dayNotes.find((n) => n.date === iso),
        };
      }),
    [monday, meals, suggestions, dayNotes],
  );

  async function moveTo(iso: string, others: MealEntry[]) {
    if (!moving) return;
    if (iso === moving.date) return setMoving(null);
    if (others.length && !swapWith) return setSwapWith({ iso, meals: others });
    const supabase = getSupabase();
    const from = moving.date;
    const results = await Promise.all([
      supabase.from("meal_entries").update({ date: iso }).eq("id", moving.id),
      ...others.map((m) =>
        supabase.from("meal_entries").update({ date: from }).eq("id", m.id),
      ),
    ]);
    const failed = results.find((r) => r.error);
    setMoveError(failed ? "Kunne ikke flytte middagen. Prøv igjen." : null);
    setSwapWith(null);
    setMoving(null);
    load();
  }

  const planned = days.filter((d) => d.meals.length > 0).length;
  // Dager merket «trenger ikke middag» (uten middag) telles ikke som ledige
  const needed = 7 - days.filter((d) => d.note?.no_dinner && !d.meals.length).length;
  const isThisWeek = toISO(startOfWeek(new Date())) === from;

  return (
    <>
      <PageHeader title="Meny" subtitle={family.name} />
      <Link
        href="/meny"
        className="btn-ghost mx-2 mt-1 inline-flex text-sm text-brand-700"
      >
        ‹ Alle uker
      </Link>
      <div className="flex items-center justify-between px-2 py-3">
        <button
          className="btn-ghost text-lg"
          onClick={() => setMonday(addDays(monday, -7))}
          aria-label="Forrige uke"
        >
          ‹
        </button>
        <button
          className="text-center"
          onClick={() => setMonday(startOfWeek(new Date()))}
        >
          <div className="font-semibold">
            Uke {isoWeek(monday)}
            {isThisWeek && (
              <span className="ml-2 rounded-full bg-brand-100 px-2 py-0.5 text-xs text-brand-700">
                denne uken
              </span>
            )}
          </div>
          <div className="text-sm text-stone-500">
            {weekRangeLabel(monday)} · {planned} av {needed} middager
          </div>
        </button>
        <button
          className="btn-ghost text-lg"
          onClick={() => setMonday(addDays(monday, 7))}
          aria-label="Neste uke"
        >
          ›
        </button>
      </div>

      {moving && (
        <div className="sticky top-0 z-20 mx-4 mb-2 flex items-center justify-between gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm text-white shadow-md">
          <span>
            Velg ny dag for <strong>{moving.title}</strong>
          </span>
          <button
            className="rounded-full bg-white/20 px-3 py-1 font-medium"
            onClick={() => setMoving(null)}
          >
            Avbryt
          </button>
        </div>
      )}
      {sync && sync.state !== "empty" && (
        <div className="card mx-4 mb-3 p-4">
          <WeekSyncPanel weekStart={from} sync={sync} onDone={reloadWeek} />
        </div>
      )}
      {planned < needed && to >= today && (
        <div className="mx-4 mb-3">
          <AiPlanButton prompt={weekPrompt(monday, planned)} />
        </div>
      )}
      {notice && (
        <p className="mx-4 mb-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800" onClick={() => setNotice(null)}>
          {notice}
        </p>
      )}
      {moveError && (
        <p className="px-4 pb-2 text-sm text-red-600">{moveError}</p>
      )}

      <ul className={`space-y-2 px-4 ${loading ? "opacity-50" : ""}`}>
        {days.map((day) => {
          const isToday = day.iso === today;
          const past = day.iso < today;
          return (
            <li
              key={day.iso}
              className={`card relative overflow-hidden ${isToday ? "border-brand-500 ring-1 ring-brand-500" : ""} ${
                moving
                  ? day.iso === moving.date
                    ? "opacity-50"
                    : "border-dashed border-brand-500"
                  : ""
              }`}
            >
              {moving && day.iso !== moving.date && (
                <button
                  className="absolute inset-0 z-10 flex items-center justify-end bg-brand-50/40 pr-4 text-sm font-semibold text-brand-700 active:bg-brand-100/60"
                  onClick={() => moveTo(day.iso, day.meals)}
                  aria-label={`Flytt til ${day.name}`}
                >
                  {day.meals.length ? "Bytt hit" : "Flytt hit"}
                </button>
              )}
              <div className="flex items-baseline justify-between px-4 pt-3">
                <span
                  className={`text-sm font-semibold ${past ? "text-stone-400" : "text-stone-700"}`}
                >
                  {day.name}{" "}
                  {day.meals
                    .map((m) => dishEmoji(m.dish?.category, m.title))
                    .filter(Boolean)
                    .map((e, i) => (
                      <span key={i} className="ml-0.5" aria-hidden>
                        {e}{" "}
                      </span>
                    ))}
                  {isToday && <span className="text-brand-700">· i dag</span>}
                </span>
                <span className="flex items-center gap-1 text-xs text-stone-400">
                  {shortDate(day.date)}
                </span>
              </div>
              {day.meals.map((meal) => (
                <button
                  key={meal.id}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-stone-50"
                  onClick={() => setEditing({ date: day.iso, meal })}
                >
                  <DishThumb
                    image={meal.dish?.image_url}
                    url={meal.recipe_url}
                    className={`h-12 w-12 ${past ? "opacity-60" : ""}`}
                  />
                  <span
                    className={`min-w-0 flex-1 text-base font-medium ${past ? "text-stone-500" : ""}`}
                  >
                    {meal.title}
                    {meal.recipe_url && !meal.dish_id && (
                      <span className="block truncate text-xs font-normal text-stone-400">
                        {hostOf(meal.recipe_url)}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-stone-500">
                    <RatingBadge ratings={ratings} k={{ dishId: meal.dish_id, url: meal.recipe_url }} />
                    {meal.recipe_url && <span title="Har oppskrift">📖</span>}
                    {meal.shopped_at ? (
                      <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800">
                        ✓ Handlet
                      </span>
                    ) : itemCounts[meal.id] ? (
                      <span className="chip py-0.5">
                        {itemCounts[meal.id]} varer
                      </span>
                    ) : null}
                  </span>
                </button>
              ))}
              {day.meals.length > 0 && (
                <button
                  className="min-h-11 w-full px-4 py-2 text-left text-sm text-stone-400 active:bg-stone-50"
                  onClick={() => setEditing({ date: day.iso, meal: null })}
                >
                  + Legg til tilbehør eller en rett til
                </button>
              )}
              {day.meals.length === 0 && day.suggestions.length > 0 && (
                <DaySuggestions
                  suggestions={day.suggestions}
                  memberId={me.id}
                  onChanged={(note) => {
                    setNotice(note ?? null);
                    load();
                    reloadWeek();
                  }}
                  onAddOwn={() => setEditing({ date: day.iso, meal: null })}
                />
              )}
              {day.meals.length === 0 && day.suggestions.length === 0 && (
                <div className="flex items-center">
                  <button
                    className={`min-h-11 flex-1 px-4 py-3 text-left text-stone-400 active:bg-stone-50 ${day.note?.no_dinner ? "text-sm" : ""}`}
                    onClick={() => setEditing({ date: day.iso, meal: null })}
                  >
                    {day.note?.no_dinner ? "+ Legg til middag likevel" : "+ Legg til middag"}
                  </button>
                  {!past && !day.note?.no_dinner && (
                    <AiPlanButton
                      prompt={dayPrompt(day.iso, day.note?.note)}
                      label="✨ Forslag fra AI"
                      className="mr-2 min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-brand-700 active:bg-brand-50"
                    />
                  )}
                </div>
              )}
              {day.note ? (
                <button
                  className="mx-4 mb-3 flex w-[calc(100%-2rem)] items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-left text-sm text-amber-900 active:bg-amber-100"
                  onClick={() => setNoteDate(day.iso)}
                  aria-label="Endre kommentar"
                >
                  <span aria-hidden>📝</span>
                  <span className="min-w-0 flex-1">
                    {day.note.note || "Trenger ikke middag"}
                    {day.note.no_dinner && day.note.note && (
                      <span className="block text-xs text-amber-700">Trenger ikke middag</span>
                    )}
                  </span>
                </button>
              ) : (
                !moving && (
                  <button
                    className="flex min-h-11 w-full items-center gap-2 border-t border-stone-100 px-4 py-2 text-left text-sm text-stone-400 active:bg-stone-50"
                    onClick={() => setNoteDate(day.iso)}
                  >
                    <span aria-hidden>📝</span> Legg til kommentar
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>

      <MealSheet
        open={!!editing}
        date={editing?.date ?? from}
        meal={editing?.meal ?? null}
        dayNote={editing ? (dayNotes.find((n) => n.date === editing.date)?.note ?? "") : ""}
        extra={!!editing && !editing.meal && days.some((d) => d.iso === editing.date && d.meals.length > 0)}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
        onMove={() => {
          setMoving(editing?.meal ?? null);
          setMoveError(null);
          setEditing(null);
        }}
      />

      <DayNoteSheet
        date={noteDate}
        note={noteDate ? dayNotes.find((n) => n.date === noteDate) : undefined}
        onClose={() => setNoteDate(null)}
        onSaved={() => {
          setNoteDate(null);
          load();
        }}
      />

      <Sheet
        open={!!swapWith}
        onClose={() => setSwapWith(null)}
        title="Bytte dager?"
      >
        {swapWith && moving && (
          <div className="space-y-4">
            <p className="text-stone-600">
              {dayName(swapWith.iso)} har allerede{" "}
              <strong>{swapWith.meals.map((m) => m.title).join(" og ")}</strong>
              . Vil du bytte, så <strong>{moving.title}</strong> blir{" "}
              {dayName(swapWith.iso).toLowerCase()} og{" "}
              {swapWith.meals.length > 1 ? (
                "de"
              ) : (
                <strong>{swapWith.meals[0].title}</strong>
              )}{" "}
              {dayName(moving.date).toLowerCase()}?
            </p>
            <div className="flex gap-3">
              <button
                className="btn-secondary flex-1"
                onClick={() => setSwapWith(null)}
              >
                Avbryt
              </button>
              <button
                className="btn-primary flex-1"
                onClick={() => moveTo(swapWith.iso, swapWith.meals)}
              >
                Bytt dagene
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function dayName(iso: string) {
  const d = fromISO(iso);
  return `${WEEKDAYS[(d.getDay() + 6) % 7]} ${shortDate(d)}`;
}
