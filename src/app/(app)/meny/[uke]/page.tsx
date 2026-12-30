"use client";

import { Icon } from "@/components/icon";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { PageHeader, PrevNext } from "@/components/page-header";
import { MealSheet } from "@/components/meal-sheet";
import { Sheet } from "@/components/sheet";
import { dishEmoji } from "@/lib/dish-categories";
import { WeekSyncPanel, useWeekData } from "@/components/week-sync";
import { AiPlanButton, DayAiPanel } from "@/components/ai-plan";
import { computeWeek } from "@/lib/week-sync";
import { useLeftovers } from "@/lib/use-leftovers";
import { useOnVisible } from "@/lib/use-on-visible";
import { weekNeeds } from "@/lib/week-plan";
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
      <WeekPageKeyed />
    </Suspense>
  );
}

/** Nye forslag fra AI-en (`n`) starter siden på nytt, så åpne ark lukkes og alt hentes igjen. */
function WeekPageKeyed() {
  return <WeekPageInner key={useSearchParams().get("n") ?? ""} />;
}

function WeekPageInner() {
  // Dagen AI-en nettopp har lagret forslag til
  const target = useSearchParams().get("forslag");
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

  const leftovers = useLeftovers(weekData);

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
  useOnVisible(load);

  // Rull til dagen med de nye forslagene, én gang
  const scrolled = useRef(false);
  useEffect(() => {
    if (loading || scrolled.current || !target || !suggestions.some((s) => s.date === target)) return;
    scrolled.current = true;
    document.getElementById(`dag-${target}`)?.scrollIntoView({ block: "start" });
  }, [loading, target, suggestions]);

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
  const open = weekNeeds(monday, meals, dayNotes, today).open.length;
  const isThisWeek = toISO(startOfWeek(new Date())) === from;

  return (
    <>
      <PageHeader
        title={`Uke ${isoWeek(monday)}`}
        subtitle={`${weekRangeLabel(monday)}, ${planned} av ${needed} middager`}
        back={{ href: "/meny", label: "Alle uker" }}
        action={
          <div className="flex items-center gap-1">
            {!isThisWeek && (
              <button
                type="button"
                className="btn-ghost whitespace-nowrap text-brand-700"
                onClick={() => setMonday(startOfWeek(new Date()))}
              >
                Denne uken
              </button>
            )}
            <PrevNext
              onPrev={() => setMonday(addDays(monday, -7))}
              onNext={() => setMonday(addDays(monday, 7))}
              prevLabel="Forrige uke"
              nextLabel="Neste uke"
            />
          </div>
        }
      />
      <div className="h-3" />

      {moving && (
        <div className="sticky top-[calc(env(safe-area-inset-top)+3.25rem)] z-20 mx-4 mb-3 flex items-center justify-between gap-2 rounded-full bg-brand-600 py-1.5 pr-1.5 pl-5 text-sm text-white shadow-[0_8px_24px_rgb(0_0_0/0.18)]">
          <span>
            Velg ny dag for <strong>{moving.title}</strong>
          </span>
          <button
            className="min-h-11 shrink-0 rounded-full bg-white/20 px-4 font-medium"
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
      {leftovers && leftovers.left.length > 0 && (
        <Link
          href={`/meny/${from}/til-overs`}
          className="card mx-4 mb-3 flex min-h-14 items-center gap-3 px-4 py-2.5 active:bg-stone-50"
        >
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Til overs denne uken</span>
            <span className="block text-sm text-stone-500">
              {leftovers.left.length} {leftovers.left.length === 1 ? "vare" : "varer"} blir ikke brukt opp
            </span>
          </span>
          <Icon name="right" size={18} className="text-stone-300" />
        </Link>
      )}
      {!loading && open > 0 && (
        <div className="mx-4 mb-3">
          <Link href={`/meny/${from}/planlegg`} className="btn-tinted flex w-full">
            <Icon name="sparkles" size={18} /> Planlegg med AI
          </Link>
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
              id={`dag-${day.iso}`}
              className={`card relative flex scroll-mt-[calc(env(safe-area-inset-top)+4rem)] overflow-hidden ${
                moving ? (day.iso === moving.date ? "opacity-50" : "ring-2 ring-brand-500 ring-inset") : ""
              }`}
            >
              {moving && day.iso !== moving.date && (
                <button
                  className="absolute inset-0 z-10 flex items-center justify-end bg-brand-50/60 pr-4 text-sm font-semibold text-brand-700 active:bg-brand-100/60"
                  onClick={() => moveTo(day.iso, day.meals)}
                  aria-label={`Flytt til ${day.name}`}
                >
                  <span className="rounded-full bg-white px-4 py-2">{day.meals.length ? "Bytt hit" : "Flytt hit"}</span>
                </button>
              )}
              {/* Ukedag og dato i egen kolonne, i dag som fylt sirkel (som i Kalender) */}
              <h2 className="w-16 shrink-0 pt-3.5 text-center" aria-label={`${day.name} ${shortDate(day.date)}${isToday ? ", i dag" : ""}`}>
                <span className={`block text-xs font-medium ${isToday ? "text-brand-700" : "text-stone-500"}`}>
                  {day.name.slice(0, 3)}
                </span>
                <span
                  className={`mx-auto mt-0.5 flex h-9 w-9 items-center justify-center rounded-full text-xl font-semibold tabular-nums ${
                    isToday ? "bg-brand-600 text-white" : past ? "text-stone-400" : ""
                  }`}
                >
                  {day.date.getDate()}
                </span>
              </h2>
              <div className="min-w-0 flex-1 py-1">
                {day.meals.map((meal) => (
                  <button
                    key={meal.id}
                    className="flex w-full items-center gap-3 rounded-2xl py-2.5 pr-4 text-left active:bg-stone-50"
                    onClick={() => setEditing({ date: day.iso, meal })}
                  >
                    <DishThumb
                      image={meal.dish?.image_url}
                      url={meal.recipe_url}
                      className={`h-12 w-12 ${past ? "opacity-60" : ""}`}
                      fallback={
                        <span
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-stone-50 text-2xl ${past ? "opacity-60" : ""}`}
                          aria-hidden
                        >
                          {dishEmoji(meal.dish?.category, meal.title) ?? "🍽️"}
                        </span>
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[1.0625rem] leading-snug font-semibold ${past ? "text-stone-500" : ""}`}>
                        {meal.title}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-2 text-sm text-stone-500 empty:hidden">
                        <RatingBadge ratings={ratings} k={{ dishId: meal.dish_id, url: meal.recipe_url }} />
                        {meal.shopped_at ? (
                          <span className="inline-flex items-center gap-1 text-brand-700">
                            <Icon name="check" size={14} /> Handlet
                          </span>
                        ) : itemCounts[meal.id] ? (
                          <span>{itemCounts[meal.id]} varer</span>
                        ) : null}
                        {meal.recipe_url && <span className="min-w-0 truncate">{hostOf(meal.recipe_url)}</span>}
                      </span>
                    </span>
                    <Icon name="right" size={18} className="text-stone-300" />
                  </button>
                ))}
                {/* Har dagen middag, vises forslagene bare når familien nettopp har bedt om dem */}
                {(day.meals.length === 0 || day.iso === target) && day.suggestions.length > 0 && (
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
                  <div className="flex min-h-14 items-center pr-2">
                    <button
                      className={`min-h-11 flex-1 text-left ${day.note?.no_dinner ? "text-sm text-stone-500" : "text-[1.0625rem] font-medium text-brand-700"} active:opacity-60`}
                      onClick={() => setEditing({ date: day.iso, meal: null })}
                    >
                      {day.note?.no_dinner ? "Legg til middag likevel" : "Legg til middag"}
                    </button>
                    {!past && !day.note?.no_dinner && (
                      <AiPlanButton label="Forslag" className="btn-ghost shrink-0 text-brand-700">
                        <DayAiPanel date={day.iso} note={day.note?.note} />
                      </AiPlanButton>
                    )}
                  </div>
                )}
                {day.note && (
                  <button
                    className="mt-1 mr-3 mb-2 flex w-[calc(100%-0.75rem)] items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-left text-sm text-amber-900 active:bg-amber-100"
                    onClick={() => setNoteDate(day.iso)}
                    aria-label="Endre kommentar"
                  >
                    <Icon name="note" size={18} />
                    <span className="min-w-0 flex-1">
                      {day.note.note || "Trenger ikke middag"}
                      {day.note.no_dinner && day.note.note && (
                        <span className="block text-xs text-amber-800">Trenger ikke middag</span>
                      )}
                    </span>
                  </button>
                )}
                {!moving && (day.meals.length > 0 || !day.note) && (
                  <div className="flex gap-5 text-sm text-stone-500">
                    {day.meals.length > 0 && (
                      <button
                        className="flex min-h-11 items-center gap-1.5 active:opacity-60"
                        onClick={() => setEditing({ date: day.iso, meal: null })}
                        aria-label="Legg til tilbehør eller en rett til"
                      >
                        <Icon name="plus" size={16} /> Tilbehør
                      </button>
                    )}
                    {!day.note && (
                      <button
                        className="flex min-h-11 items-center gap-1.5 active:opacity-60"
                        onClick={() => setNoteDate(day.iso)}
                      >
                        <Icon name="note" size={16} /> Legg til kommentar
                      </button>
                    )}
                  </div>
                )}
              </div>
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
