"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AiPlanPanel, leftoversPrompt } from "@/components/ai-plan";
import { useFamily } from "@/components/family-provider";
import { Icon } from "@/components/icon";
import { PageHeader, PrevNext } from "@/components/page-header";
import { ProductThumb } from "@/components/product-thumb";
import { Sheet } from "@/components/sheet";
import { useWeekData } from "@/components/week-sync";
import { WEEKDAYS, addDays, fromISO, isoWeek, shortDate, startOfWeek, toISO, weekRangeLabel } from "@/lib/dates";
import { noteFor } from "@/lib/day-notes";
import type { Leftover } from "@/lib/leftovers";
import { getSupabase } from "@/lib/supabase/client";
import type { DayNote } from "@/lib/types";
import { useLeftovers } from "@/lib/use-leftovers";
import { weekNeeds } from "@/lib/week-plan";

export default function LeftoversPage() {
  return (
    <Suspense>
      <Leftovers />
    </Suspense>
  );
}

function Leftovers() {
  const { uke } = useParams<{ uke: string }>();
  const from = toISO(startOfWeek(/^\d{4}-\d{2}-\d{2}$/.test(uke) ? fromISO(uke) : new Date()));
  return <LeftoversInner key={from} from={from} />;
}

function LeftoversInner({ from }: { from: string }) {
  const router = useRouter();
  const monday = useMemo(() => fromISO(from), [from]);
  const { data } = useWeekData(from, toISO(addDays(monday, 6)));
  const result = useLeftovers(data);
  const go = (days: number) => router.replace(`/meny/${toISO(addDays(monday, days))}/til-overs`);

  /** Varer brukeren har krysset av eller på selv. Ellers er de som bør brukes snart, valgt. */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [asking, setAsking] = useState(false);
  const isOn = (l: Leftover) => toggled[l.key] ?? l.soon;
  const chosen = result?.left.filter(isOn) ?? [];
  const soon = result?.left.filter((l) => l.soon) ?? [];
  const keeps = result?.left.filter((l) => !l.soon) ?? [];
  const toggle = (l: Leftover) => setToggled((t) => ({ ...t, [l.key]: !isOn(l) }));

  return (
    <>
      <PageHeader
        title="Til overs"
        subtitle={`Uke ${isoWeek(monday)}, ${weekRangeLabel(monday)}`}
        back={{ href: `/meny/${from}`, label: `Uke ${isoWeek(monday)}` }}
        action={<PrevNext onPrev={() => go(-7)} onNext={() => go(7)} prevLabel="Forrige uke" nextLabel="Neste uke" />}
      />
      {!data || !result ? (
        <p className="p-10 text-center text-stone-500">Regner ut …</p>
      ) : !data.ingredients.length ? (
        <p className="px-8 py-10 text-center text-stone-500">
          Ingen middager med varer denne uken. Legg inn middager, så ser du her hva som blir til overs.
        </p>
      ) : (
        <>
          <p className="px-4 pt-2 text-sm text-stone-600">
            {result.left.length
              ? "Dette må kjøpes i hele pakker eller stykk, men blir ikke brukt opp av ukens middager."
              : result.unknown.length
                ? "Ingen av varene vi kan regne på, blir til overs."
                : "Alt som må kjøpes denne uken, blir brukt opp."}
          </p>
          <LeftoverList title="Bør brukes snart" rows={soon} isOn={isOn} onToggle={toggle} />
          <LeftoverList title="Holder seg" rows={keeps} isOn={isOn} onToggle={toggle} />

          {result.unknown.length > 0 && (
            <details className="card group mx-4 mt-6">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                <span>
                  Ikke regnet med <span className="text-stone-500">({result.unknown.length})</span>
                </span>
                <Icon name="down" size={18} className="text-stone-400 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="divide-y divide-stone-100 border-t border-stone-100">
                {result.unknown.map((u) => (
                  <li key={u.key} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                    <span className="min-w-0">
                      {u.name}
                      {u.quantity && <span className="text-stone-500"> · {u.quantity}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-stone-500">{u.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {result.left.length > 0 && (
            <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-10 mx-4 mt-4">
              <button
                type="button"
                className="btn-primary flex w-full items-center justify-center gap-2 shadow-[0_8px_24px_rgb(0_0_0/0.18)] disabled:opacity-100"
                disabled={!chosen.length}
                onClick={() => setAsking(true)}
              >
                <Icon name="sparkles" size={18} />
                {chosen.length
                  ? `Finn en rett med ${chosen.length} ${chosen.length === 1 ? "vare" : "varer"}`
                  : "Velg varer å bruke opp"}
              </button>
            </div>
          )}
        </>
      )}
      <Sheet open={asking} onClose={() => setAsking(false)} title="Rett som bruker opp restene">
        {asking && <AskPanel monday={monday} leftovers={chosen} />}
      </Sheet>
    </>
  );
}

function LeftoverList({
  title,
  rows,
  isOn,
  onToggle,
}: {
  title: string;
  rows: Leftover[];
  isOn: (l: Leftover) => boolean;
  onToggle: (l: Leftover) => void;
}) {
  if (!rows.length) return null;
  return (
    <section className="mt-5 px-4">
      <h2 className="section-title">{title}</h2>
      <ul className="card mt-2 divide-y divide-stone-100">
        {rows.map((l) => (
          <li key={l.key}>
            <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2.5 active:bg-stone-50">
              <input type="checkbox" className="check checked:bg-brand-600" checked={isOn(l)} onChange={() => onToggle(l)} />
              <ProductThumb product={{ name: l.name, category: l.category, image_url: null }} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-medium">{l.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {l.approx && "ca. "}
                    {l.left}
                  </span>
                </span>
                <span className="block text-sm text-stone-500">
                  Kjøper {l.bought}, bruker {l.used}
                </span>
                <span className="block truncate text-sm text-stone-500">{l.meals.join(", ")}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Velg en ledig dag (denne uken, ellers neste), så lages teksten til AI-en. */
function AskPanel({ monday, leftovers }: { monday: Date; leftovers: Leftover[] }) {
  const { family } = useFamily();
  const [days, setDays] = useState<{ open: string[]; first: string | undefined; notes: DayNote[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    const from = toISO(monday);
    const to = toISO(addDays(monday, 13));
    Promise.all([
      supabase
        .from("meal_entries")
        .select("date")
        .eq("family_id", family.id)
        .eq("meal_type", "dinner")
        .gte("date", from)
        .lte("date", to),
      supabase.from("day_notes").select("*").eq("family_id", family.id).gte("date", from).lte("date", to),
    ]).then(([m, n]) => {
      if (m.error || n.error) return setFailed(true);
      const notes = n.data as DayNote[];
      const today = toISO(new Date());
      const openIn = (start: Date) => weekNeeds(start, m.data as { date: string }[], notes, today).open;
      const thisWeek = openIn(monday);
      const nextWeek = openIn(addDays(monday, 7));
      // Restene finnes først når de andre middagene er laget: sist i uken, ellers tidlig neste uke
      setDays(
        thisWeek.length
          ? { open: thisWeek, first: thisWeek.at(-1), notes }
          : { open: nextWeek, first: nextWeek[0], notes },
      );
    });
  }, [family.id, monday]);

  if (failed) return <p className="text-sm text-red-600">Kunne ikke hente ledige dager. Lukk og prøv igjen.</p>;
  if (!days) return <p className="py-6 text-center text-stone-500">Henter ledige dager …</p>;
  if (!days.open.length)
    return (
      <p className="text-stone-600">
        Det er ingen ledige dager denne eller neste uke. Flytt eller fjern en middag, så kan du finne en rett her.
      </p>
    );

  const date = picked ?? days.first ?? days.open[0];
  const list = leftovers
    .map((l) => `${l.name.toLowerCase()} (${l.approx ? "ca. " : ""}${l.left})`)
    .join(", ");
  const prompt = leftoversPrompt(date, noteFor(days.notes, date)?.note, list, "Dette blir til overs av ukens innkjøp");
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-sm font-medium text-stone-600">Hvilken dag?</p>
        <div role="group" aria-label="Velg dag" className="flex flex-wrap gap-2">
          {days.open.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === date}
              className={`min-h-11 rounded-full px-4 text-sm ${d === date ? "bg-brand-600 font-semibold text-white" : "bg-fill font-medium text-stone-700 active:bg-fill-pressed"}`}
              onClick={() => setPicked(d)}
            >
              {WEEKDAYS[(fromISO(d).getDay() + 6) % 7].slice(0, 3)} {shortDate(fromISO(d))}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-stone-600">
        Åpne teksten i Claude eller ChatGPT. Forslagene dukker opp på dagen du velger.
      </p>
      <AiPlanPanel key={prompt} prompt={prompt} target={{ kind: "day", date }} />
    </div>
  );
}
