"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { Icon } from "@/components/icon";
import { AiPlanButton, AiPlanPanel, weekPrompt } from "@/components/ai-plan";
import { DishThumb } from "@/components/recipe-link-card";
import { HeartButton, useDishFavorites } from "@/components/dish-favorites";
import { chooseSuggestion } from "@/lib/meal-suggestions";
import { syncMeal } from "@/lib/week-sync";
import { useOnVisible } from "@/lib/use-on-visible";
import { weekNeeds } from "@/lib/week-plan";
import { suggestWeekDishes, type NearbyMeal } from "@/lib/suggest";
import { planningNotes } from "@/lib/planning-notes";
import { noteFor, wantsQuick } from "@/lib/day-notes";
import { loadDishes } from "@/lib/dishes";
import { loadRatings } from "@/lib/ratings";
import { dishEmoji } from "@/lib/dish-categories";
import { hostOf, useLinkPreview } from "@/lib/link-preview";
import { WEEKDAYS, addDays, fromISO, isoWeek, startOfWeek, toISO } from "@/lib/dates";
import type { DayNote, Dish, DishRating, WeekSuggestion } from "@/lib/types";

/** Et forslag på siden: fra AI-en (lagret i week_suggestions) eller fra familiens egne retter. */
type Idea = {
  key: string;
  /** Raden i week_suggestions, null for forslag fra rettebanken */
  rowId: string | null;
  title: string;
  recipe_url: string | null;
  dish_id: string | null;
  image: string | null;
  category: string | null;
  minutes: number | null;
  source: string | null;
  reason: string | null;
  suggested: string | null;
};

type Meal = NearbyMeal & { id: string };

export default function PlanWeekPage() {
  return (
    <Suspense>
      <PlanWeek />
    </Suspense>
  );
}

function PlanWeek() {
  const { uke } = useParams<{ uke: string }>();
  const from = toISO(startOfWeek(/^\d{4}-\d{2}-\d{2}$/.test(uke) ? fromISO(uke) : new Date()));
  return <PlanWeekInner key={from} from={from} />;
}

function PlanWeekInner({ from }: { from: string }) {
  const { family, me, members } = useFamily();
  const fav = useDishFavorites();
  const router = useRouter();
  const monday = useMemo(() => fromISO(from), [from]);
  const to = toISO(addDays(monday, 6));
  const today = toISO(new Date());

  // Middagene to uker før og etter også, så egne retter ikke gjentas
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [notes, setNotes] = useState<DayNote[]>([]);
  const [rows, setRows] = useState<WeekSuggestion[]>([]);
  const [bank, setBank] = useState<{ dishes: Dish[]; ratings: DishRating[] } | null>(null);
  const [own, setOwn] = useState<Idea[] | null>(null);

  /** Dag → forslaget som er valgt for dagen */
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [addToList, setAddToList] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<string[]>([]);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const [m, n, s] = await Promise.all([
      supabase
        .from("meal_entries")
        .select("id,date,title,dish_id,dish:dishes(category)")
        .eq("family_id", family.id)
        .eq("meal_type", "dinner")
        .gte("date", toISO(addDays(monday, -14)))
        .lte("date", toISO(addDays(monday, 20)))
        .order("created_at"),
      supabase.from("day_notes").select("*").eq("family_id", family.id).gte("date", from).lte("date", to),
      supabase.from("week_suggestions").select("*").eq("family_id", family.id).eq("week_start", from).order("position"),
    ]);
    if (m.error || n.error) return setError("Kunne ikke hente uken. Prøv igjen.");
    setMeals(m.data as unknown as Meal[]);
    setNotes(n.data as DayNote[]);
    setRows((s.data as WeekSuggestion[]) ?? []);
  }, [family.id, monday, from, to]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    Promise.all([loadDishes(family.id), loadRatings(family.id)]).then(([dishes, ratings]) =>
      setBank({ dishes, ratings }),
    );
  }, [load, family.id]);

  useOnVisible(load);

  // Forslagene fra AI-en dukker opp mens siden er åpen
  useEffect(() => {
    const supabase = getSupabase();
    const channel = supabase.channel(`plan-week:${family.id}:${from}`);
    for (const table of ["week_suggestions", "meal_entries", "day_notes"])
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `family_id=eq.${family.id}` },
        () => load(),
      );
    channel.subscribe((status: string) => {
      // Kom tilbake etter brudd: forslag kan være lagret i mellomtiden
      if (status === "SUBSCRIBED") load();
    });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [family.id, from, load]);

  const weekMeals = useMemo(() => (meals ?? []).filter((m) => m.date >= from && m.date <= to), [meals, from, to]);
  const needs = useMemo(() => weekNeeds(monday, weekMeals, notes, today), [monday, weekMeals, notes, today]);

  // Egne retter regnes ut én gang, så kortene ikke bytter plass mens man velger
  if (!own && meals && bank && fav.loaded)
    setOwn(
      suggestWeekDishes({
        days: needs.open.map((date) => ({ date, quick: wantsQuick(noteFor(notes, date)?.note) })),
        count: needs.wanted,
        dishes: bank.dishes,
        nearby: meals,
        members,
        familyId: family.id,
        ratings: bank.ratings,
        notes: planningNotes(family),
        favorites: new Set(fav.favorites.map((f) => f.id)),
      }).map(({ dish, reason, date }) => ({
        key: `dish:${dish.id}`,
        rowId: null,
        title: dish.name,
        recipe_url: dish.url,
        dish_id: dish.id,
        image: dish.image_url,
        category: dish.category,
        minutes: dish.minutes,
        source: "Rettene deres",
        reason,
        // Bare et tips når dagen har betydning (fast rett eller travel dag)
        suggested: /^(Fast|Rask)/.test(reason) ? date : null,
      })),
    );

  // Forslagene fra AI-en først. Er det for få, fylles det på med familiens egne retter
  const ideas = useMemo(() => {
    const dishById = new Map((bank?.dishes ?? []).map((d) => [d.id, d]));
    const ai = rows.map((r): Idea => {
      const dish = r.dish_id ? dishById.get(r.dish_id) : undefined;
      return {
        key: r.id,
        rowId: r.id,
        title: r.title,
        recipe_url: r.recipe_url,
        dish_id: r.dish_id,
        image: dish?.image_url ?? null,
        category: dish?.category ?? null,
        minutes: dish?.minutes ?? null,
        source: r.source === "Rettebanken" ? "Rettene deres" : r.source,
        reason: r.reason,
        suggested: r.suggested_date,
      };
    });
    const names = new Set([...ai, ...weekMeals].map((x) => x.title.trim().toLowerCase()));
    const ids = new Set([...ai, ...weekMeals].map((x) => x.dish_id).filter(Boolean));
    const fill = (own ?? []).filter((i) => !ids.has(i.dish_id) && !names.has(i.title.trim().toLowerCase()));
    return [...ai, ...fill.slice(0, Math.max(0, needs.wanted - ai.length))];
  }, [rows, own, bank, weekMeals, needs.wanted]);

  // Valg som fortsatt gjelder: dagen er ledig, og forslaget finnes
  const chosen = needs.open.flatMap((date) => {
    const idea = ideas.find((i) => i.key === picks[date]);
    return idea ? [{ date, idea }] : [];
  });

  function toggle(date: string, key: string) {
    setPicks((prev) => {
      const next = Object.fromEntries(Object.entries(prev).filter(([d, k]) => d !== date && k !== key));
      if (prev[date] !== key) next[date] = key;
      return next;
    });
  }

  async function save() {
    const supabase = getSupabase();
    setError(null);
    setNotices([]);
    setSaving("Legger inn …");
    // Noen andre i familien kan ha lagt inn middag i mellomtiden
    const { data: taken, error: e } = await supabase
      .from("meal_entries")
      .select("date")
      .eq("family_id", family.id)
      .eq("meal_type", "dinner")
      .in("date", chosen.map((c) => c.date));
    if (e) {
      setSaving(null);
      return setError("Fikk ikke lagt inn middagene. Prøv igjen.");
    }
    const occupied = new Set((taken as { date: string }[]).map((t) => t.date));
    const found: string[] = [];
    let failed: string | null = null;
    let done = 0;
    for (const { date, idea } of chosen) {
      if (occupied.has(date)) {
        found.push(`${dayName(date)} har fått middag i mellomtiden, så «${idea.title}» ble ikke lagt inn.`);
        continue;
      }
      setSaving(`Legger inn ${done + 1} av ${chosen.length} …`);
      // Husket lenke: middagen kobles til retten i forslagsbanken
      const linked = idea.dish_id
        ? undefined
        : fav.favorites.find((d) => d.url && d.url === idea.recipe_url && d.family_id === family.id);
      const res = await chooseSuggestion(
        {
          family_id: family.id,
          date,
          title: idea.title,
          recipe_url: idea.recipe_url,
          dish_id: idea.dish_id ?? linked?.id ?? null,
          // Begrunnelsen for egne retter («Laget 3 ganger») hører ikke hjemme som notat på middagen
          reason: idea.rowId ? idea.reason : null,
        },
        me.id,
        idea.rowId ? "ai" : "manual",
      );
      if ("error" in res) {
        failed = `Fikk ikke lagt inn «${idea.title}»: ${res.error}`;
        break;
      }
      done += 1;
      if (res.note) found.push(`${idea.title}: ${res.note}`);
      if (addToList) {
        const err = await syncMeal(family.id, me.id, res.mealId, date);
        if (err) found.push(`${idea.title} er lagt inn, men varene kom ikke i handlelisten: ${err}`);
      }
      if (idea.rowId) await supabase.from("week_suggestions").delete().eq("id", idea.rowId);
    }
    const finished = !failed && done === needs.open.length;
    // Alle dagene har middag: resten av forslagene trengs ikke lenger
    if (finished) await supabase.from("week_suggestions").delete().eq("family_id", family.id).eq("week_start", from);
    if (finished && !found.length) return router.push(`/meny/${from}`);
    await load();
    setPicks({});
    setNotices(found);
    setError(failed);
    setSaving(null);
  }

  async function remember(i: Idea) {
    const err = i.dish_id
      ? await fav.toggle(i.dish_id, !fav.isFavorite(i.dish_id))
      : fav.isLinkFavorite(i.recipe_url)
        ? await fav.forgetLink(i.recipe_url!)
        : await fav.rememberLink({ title: i.title, url: i.recipe_url! });
    if (err) setError(err);
  }

  const loading = !meals || !own;
  const hasAi = rows.length > 0;
  const days = WEEKDAYS.map((name, i) => {
    const iso = toISO(addDays(monday, i));
    return {
      name,
      iso,
      meal: weekMeals.find((m) => m.date === iso),
      away: needs.away.includes(iso),
      idea: chosen.find((c) => c.date === iso)?.idea,
      past: iso < today,
    };
  });

  return (
    <>
      <PageHeader
        title={`Planlegg uke ${isoWeek(monday)}`}
        subtitle={
          loading
            ? undefined
            : needs.open.length
              ? `${needs.open.length} ${needs.open.length === 1 ? "dag" : "dager"} trenger middag`
              : "Ingen dager trenger middag"
        }
        back={{ href: `/meny/${from}`, label: `Uke ${isoWeek(monday)}` }}
      />
      {error && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notices.length > 0 && (
        <ul className="mx-4 mt-3 space-y-1 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {notices.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {loading ? (
        !error && <p className="p-10 text-center text-stone-500">Finner forslag …</p>
      ) : (
        <>
          <ol className="card mx-4 mt-3 grid grid-cols-7 px-1.5 py-3 text-center">
            {days.map((d) => (
              <DayCell key={d.iso} {...d} />
            ))}
          </ol>

          {needs.open.length === 0 ? (
            <p className="px-8 py-10 text-center text-stone-500">
              Alle dagene er planlagt, passert eller merket «trenger ikke middag».
            </p>
          ) : (
            <>
              {!hasAi && (
                <section className="card mx-4 mt-3 p-4">
                  <h2 className="font-semibold">Få {needs.wanted} forslag fra AI</h2>
                  <p className="mt-0.5 mb-3 text-sm text-stone-600">
                    Ett til hver dag som trenger middag, og tre ekstra å velge mellom. Forslagene dukker opp her.
                  </p>
                  <AiPlanButton label="Spør AI-en">
                    <AiPlanPanel prompt={weekPrompt(monday, needs)} target={{ kind: "week", date: from }} />
                  </AiPlanButton>
                </section>
              )}
              {ideas.length > 0 && (
                <>
                  <div className="mt-6 px-4">
                    <h2 className="section-title">{hasAi ? "Velg dag for rettene" : "Fra rettene deres"}</h2>
                    {!hasAi && <p className="text-sm text-stone-500">Velg dag for dem du vil ha.</p>}
                  </div>
                  <ul className="mt-2 space-y-2 px-4">
                    {ideas.map((i) => (
                      <IdeaCard
                        key={i.key}
                        idea={i}
                        open={needs.open}
                        picks={Object.fromEntries(chosen.map((c) => [c.date, c.idea.key]))}
                        disabled={!!saving}
                        onPick={(date) => toggle(date, i.key)}
                        remembered={i.dish_id ? fav.isFavorite(i.dish_id) : fav.isLinkFavorite(i.recipe_url)}
                        onRemember={() => remember(i)}
                      />
                    ))}
                  </ul>
                  <label className="card mx-4 mt-3 flex min-h-12 items-center justify-between gap-3 px-4 py-2">
                    Legg varene i handlelisten
                    <input
                      type="checkbox"
                      className="switch"
                      checked={addToList}
                      disabled={!!saving}
                      onChange={(e) => setAddToList(e.target.checked)}
                    />
                  </label>
                </>
              )}
              {hasAi && (
                <div className="mx-4 mt-3">
                  {/* key: arket lukkes når nye forslag kommer */}
                  <AiPlanButton key={rows[0].id} label="Få nye forslag" className="btn-ghost w-full text-brand-700">
                    <AiPlanPanel prompt={weekPrompt(monday, needs)} target={{ kind: "week", date: from }} />
                  </AiPlanButton>
                </div>
              )}
              {chosen.length > 0 && (
                <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-10 mx-4 mt-3">
                  <button
                    type="button"
                    className="btn-primary w-full shadow-[0_8px_24px_rgb(0_0_0/0.18)] disabled:opacity-100"
                    disabled={!!saving}
                    onClick={save}
                  >
                    {saving ?? `Legg inn ${chosen.length} ${chosen.length === 1 ? "middag" : "middager"}`}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

/** Én dag i ukestripen: planlagt rett, valgt forslag, «Borte» eller ledig. */
function DayCell({
  name,
  iso,
  meal,
  idea,
  away,
  past,
}: {
  name: string;
  iso: string;
  meal?: Meal;
  idea?: Idea;
  away: boolean;
  past: boolean;
}) {
  const status = meal?.title ?? idea?.title ?? (away ? "Trenger ikke middag" : past ? "Passert" : "Ledig");
  return (
    <li aria-label={`${name}: ${status}`}>
      <span className={`block text-xs font-medium ${away || past ? "text-stone-400" : "text-stone-500"}`}>
        {name.slice(0, 3)}
      </span>
      <span
        aria-hidden
        className={`mx-auto mt-1 flex h-10 w-10 items-center justify-center rounded-full text-xl ${
          idea
            ? "bg-brand-100 ring-2 ring-brand-600"
            : meal
              ? "bg-stone-100"
              : away || past
                ? "text-base text-stone-400"
                : "border-[1.5px] border-dashed border-stone-400 text-base font-semibold"
        }`}
      >
        {meal
          ? (dishEmoji(meal.dish?.category, meal.title) ?? "🍽️")
          : idea
            ? (dishEmoji(idea.category, idea.title) ?? "🍽️")
            : away
              ? "–"
              : fromISO(iso).getDate()}
      </span>
      <span aria-hidden className="mt-0.5 block h-4 text-[0.6875rem] text-stone-500">
        {away ? "Ingen" : ""}
      </span>
    </li>
  );
}

function IdeaCard({
  idea,
  open,
  picks,
  disabled,
  onPick,
  remembered,
  onRemember,
}: {
  idea: Idea;
  open: string[];
  picks: Record<string, string>;
  disabled: boolean;
  onPick: (date: string) => void;
  remembered: boolean;
  onRemember: () => void;
}) {
  // Tid og bilde hentes fra oppskriftssiden når kortet vises, og lagres ikke
  const preview = useLinkPreview(idea.recipe_url);
  const minutes = idea.minutes ?? preview?.minutes;
  const meta = [idea.source ?? hostOf(idea.recipe_url), minutes && `${minutes} min`].filter(Boolean).join(" · ");
  const picked = open.some((d) => picks[d] === idea.key);
  const suggested = idea.suggested && open.includes(idea.suggested) ? idea.suggested : null;
  return (
    <li className={`card p-4 ${picked ? "ring-2 ring-brand-600 ring-inset" : ""}`}>
      <div className="flex gap-3">
        <DishThumb
          image={idea.image}
          url={idea.recipe_url}
          className="h-16 w-16"
          fallback={
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-3xl" aria-hidden>
              {dishEmoji(idea.category, idea.title) ?? "🍽️"}
            </span>
          }
        />
        <div className="min-w-0 flex-1">
          <h3 className="leading-snug font-semibold">{idea.title}</h3>
          {meta && <p className="text-sm text-stone-500">{meta}</p>}
          {idea.reason && <p className="mt-0.5 text-sm text-stone-600">{idea.reason}</p>}
          {idea.recipe_url && (
            <a
              href={idea.recipe_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-700"
            >
              Vis oppskrift <Icon name="external" size={14} />
            </a>
          )}
        </div>
        {(idea.dish_id || idea.recipe_url) && (
          <HeartButton on={remembered} onToggle={onRemember} label={idea.title} className="-mt-2.5 -mr-3 h-11 w-11" />
        )}
      </div>
      {suggested && <p className="mt-2 text-sm text-stone-500">Passer best {dayName(suggested).toLowerCase()}</p>}
      <div
        role="group"
        aria-label={`Velg dag for ${idea.title}`}
        className="mt-2 grid gap-1"
        style={{ gridTemplateColumns: `repeat(${Math.max(open.length, 4)}, minmax(0, 1fr))` }}
      >
        {open.map((date) => {
          const on = picks[date] === idea.key;
          const other = !!picks[date] && !on;
          return (
            <button
              key={date}
              type="button"
              aria-pressed={on}
              aria-label={`${dayName(date)}${other ? ", opptatt av et annet forslag" : ""}`}
              disabled={disabled}
              className={`min-h-11 rounded-full text-sm font-semibold transition-colors ${
                on
                  ? "bg-brand-600 text-white"
                  : other
                    ? "text-stone-400"
                    : "bg-fill text-stone-900 active:bg-fill-pressed"
              }`}
              onClick={() => onPick(date)}
            >
              {dayName(date).slice(0, 3)}
            </button>
          );
        })}
      </div>
    </li>
  );
}

function dayName(iso: string) {
  return WEEKDAYS[(fromISO(iso).getDay() + 6) % 7];
}
