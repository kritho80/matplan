"use client";

import { Icon } from "@/components/icon";
import { useId, useState } from "react";
import Link from "next/link";
import { useFamily } from "@/components/family-provider";
import { Segmented } from "@/components/segmented";
import { Sheet } from "@/components/sheet";
import { WEEKDAYS, fromISO, isoWeek, shortDate, weekRangeLabel } from "@/lib/dates";
import { suggestCategories, type SuggestCategoryId } from "@/lib/suggest-categories";
import { rememberAiRequest, type AiTarget } from "@/lib/ai-request";
import type { WeekNeeds } from "@/lib/week-plan";

/**
 * Ferdig tekst til familiens egen AI (Claude/ChatGPT med Matplan koblet til).
 * Familiens faste regler står ikke her: AI-en henter dem selv via get_planning_context.
 */
export function weekPrompt(monday: Date, needs: WeekNeeds) {
  const week = `uke ${isoWeek(monday)} (${weekRangeLabel(monday)})`;
  const away = needs.away.length ? ` Vi trenger ikke middag ${dayList(needs.away)}.` : "";
  return `Foreslå ${needs.wanted} middager for ${week} med Matplan, og lagre dem som ukesforslag så jeg kan velge dag i appen. Vi trenger middag ${dayList(needs.open)}.${away}`;
}

/** «mandag, tirsdag og fredag» */
function dayList(dates: string[]) {
  const names = dates.map((d) => WEEKDAYS[(fromISO(d).getDay() + 6) % 7].toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} og ${names.at(-1)}` : names[0];
}

function dayPrompt(date: string, note: string | null | undefined, ask = "3 middager") {
  const d = fromISO(date);
  const day = WEEKDAYS[(d.getDay() + 6) % 7].toLowerCase();
  const extra = note?.trim() ? ` (${note.trim().replace(/[.\s]+$/, "")})` : "";
  return `Foreslå ${ask} til ${day} ${shortDate(d)}${extra} med Matplan, og lagre dem som forslag så jeg kan velge i appen.`;
}

/**
 * Tekst til AI-en når familien vil bruke opp rester. Hver linje eller hvert komma er én rest.
 * `intro` sier hvor restene kommer fra (det de har nå, eller det som blir til overs av ukens innkjøp).
 */
export function leftoversPrompt(
  date: string,
  note: string | null | undefined,
  leftovers: string,
  intro = "Vi har igjen",
) {
  const d = fromISO(date);
  const day = WEEKDAYS[(d.getDay() + 6) % 7].toLowerCase();
  const extra = note?.trim() ? ` (${note.trim().replace(/[.\s]+$/, "")})` : "";
  return `Foreslå 3 middager til ${day} ${shortDate(d)}${extra} med Matplan som bruker opp rester. ${intro}: ${leftovers}. Bruk mest mulig av restene og minst mulig nytt, skriv i begrunnelsen hvilke rester retten bruker, og lagre dem som forslag så jeg kan velge i appen.`;
}

/** «kokt ris\nhalv kylling, » → «kokt ris, halv kylling» */
function leftoverList(text: string) {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim().replace(/[.\s]+$/, ""))
    .filter(Boolean)
    .join(", ");
}

/** Tekst til AI-en når familien vet hvilken rett de vil ha, f.eks. «pinnekjøtt». */
export function dishPrompt(date: string, dish: string, note?: string | null) {
  const d = fromISO(date);
  const day = WEEKDAYS[(d.getDay() + 6) % 7].toLowerCase();
  const extra = note?.trim() ? ` (${note.trim().replace(/[.\s]+$/, "")})` : "";
  return `Finn 3 oppskrifter på «${dish.trim()}» til ${day} ${shortDate(d)}${extra} på norske oppskriftssider med Matplan, og lagre dem som forslag så jeg kan velge i appen.`;
}

/** `target` er dagen eller uken forslagene gjelder, så Matplan kan åpne dem når AI-en er ferdig. */
export function AiPlanPanel({ prompt, target }: { prompt: string; target: AiTarget }) {
  const { family } = useFamily();
  const [copied, setCopied] = useState(false);
  const q = encodeURIComponent(prompt);

  const remember = () => rememberAiRequest(family.id, target);

  async function copy() {
    remember();
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-3" data-ai-plan>
      <button
        type="button"
        onClick={copy}
        className="flex w-full items-center gap-3 rounded-[1.375rem] bg-brand-50 p-4 text-left"
      >
        <span className="flex-1 text-brand-900">«{prompt}»</span>
        <span className="shrink-0 text-sm font-medium text-brand-700">{copied ? "Kopiert" : "Kopier"}</span>
      </button>
      <div className="grid grid-cols-2 gap-2">
        <a className="btn-primary text-center" href={`https://claude.ai/new?q=${q}`} target="_blank" rel="noreferrer" onClick={remember}>
          Åpne i Claude
        </a>
        <a className="btn-secondary text-center" href={`https://chatgpt.com/?q=${q}`} target="_blank" rel="noreferrer" onClick={remember}>
          Åpne i ChatGPT
        </a>
      </div>
      <Link href="/familie#tilkoblinger" className="block text-center text-sm font-medium text-brand-700">
        Første gang? Koble Matplan til AI-en din
      </Link>
    </div>
  );
}

/** Forslag til én dag: ut fra en kategori, eller ut fra restene familien har igjen. */
export function DayAiPanel({ date, note }: { date: string; note?: string | null }) {
  const [mode, setMode] = useState<"kategori" | "rester">("kategori");
  const [leftovers, setLeftovers] = useState("");
  return (
    <div className="space-y-4">
      <Segmented
        options={[
          ["kategori", "Ny middag"],
          ["rester", "Bruk rester"],
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === "kategori" ? (
        <CategoryPanel date={date} note={note} />
      ) : (
        <LeftoversPanel date={date} note={note} value={leftovers} onChange={setLeftovers} />
      )}
    </div>
  );
}

/** Skriv hva dere har igjen, så følger det med i teksten til AI-en. Lagres ikke. */
function LeftoversPanel({
  date,
  note,
  value,
  onChange,
}: {
  date: string;
  note?: string | null;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  const list = leftoverList(value);
  const prompt = leftoversPrompt(date, note, list);
  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor={id}>
          Hva har dere igjen?
        </label>
        <textarea
          id={id}
          className="input block resize-none bg-white!"
          rows={3}
          maxLength={500}
          placeholder="F.eks. kokt ris, en halv kylling, brokkoli"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      {list ? (
        <AiPlanPanel key={prompt} prompt={prompt} target={{ kind: "day", date }} />
      ) : (
        <p className="text-sm text-stone-500">Skriv inn minst én ingrediens, så lager vi teksten til AI-en.</p>
      )}
    </div>
  );
}

/** Velg en av familiens kategorier (eller ingen), så følger den med i teksten til AI-en. */
function CategoryPanel({ date, note }: { date: string; note?: string | null }) {
  const { family, isAdmin } = useFamily();
  const categories = suggestCategories(family);
  const [category, setCategory] = useState<SuggestCategoryId | "ingen">("ingen");
  const chosen = categories.find((c) => c.id === category);
  const value = chosen?.id ?? "ingen";
  const options = [["ingen", "Ingen"] as const, ...categories.map((c) => [c.id, c.label] as const)];
  const prompt = dayPrompt(date, note, chosen?.ask);
  return (
    <div className="space-y-3">
      {(categories.length > 0 || isAdmin) && (
        <div>
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-stone-600">Kategori</p>
            {isAdmin && (
              <Link href="/familie#planlegging" className="btn-ghost -mr-3 text-brand-700">
                Endre utvalg
              </Link>
            )}
          </div>
          {/* Over fem valg får ikke plass på én linje på mobil */}
          {options.length > 5 ? (
            <div role="group" aria-label="Kategori" className="flex flex-wrap gap-2">
              {options.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={value === id}
                  className={`min-h-11 rounded-full px-4 text-sm ${value === id ? "bg-brand-600 font-semibold text-white" : "bg-fill font-medium text-stone-700 active:bg-fill-pressed"}`}
                  onClick={() => setCategory(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            categories.length > 0 && <Segmented options={options} value={value} onChange={setCategory} />
          )}
        </div>
      )}
      {/* key: «Kopiert» nullstilles når teksten endres */}
      <AiPlanPanel key={prompt} prompt={prompt} target={{ kind: "day", date }} />
    </div>
  );
}

/** «✨ Planlegg med AI»-knapp som åpner et bunnark med ferdig tekst. */
export function AiPlanButton({
  children,
  label = "Planlegg med AI",
  className = "btn-tinted flex w-full items-center justify-center gap-2",
}: {
  /** Innholdet i arket: AiPlanPanel eller DayAiPanel */
  children: React.ReactNode;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Icon name="sparkles" size={18} />
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Middagsforslag fra AI">
        <p className="mb-3 text-sm text-stone-600">
          Lim inn teksten i Claude eller ChatGPT. Har du koblet Matplan til, ser AI-en allergier, preferanser og
          rettene deres. Kom tilbake hit når den er ferdig, så åpnes forslagene av seg selv.
        </p>
        {children}
      </Sheet>
    </>
  );
}

