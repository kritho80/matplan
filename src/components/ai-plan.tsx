"use client";

import { Icon } from "@/components/icon";
import { useState } from "react";
import Link from "next/link";
import { Segmented } from "@/components/segmented";
import { Sheet } from "@/components/sheet";
import { WEEKDAYS, fromISO, isoWeek, shortDate, weekRangeLabel } from "@/lib/dates";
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

/** Kategorier familien kan be om når AI-en skal foreslå middag til én dag. «Ingen» = AI-en velger fritt. */
const SUGGEST_CATEGORIES = [
  { id: "ingen", label: "Ingen", ask: "3 middager" },
  { id: "fisk", label: "Fisk", ask: "3 middager med fisk eller sjømat" },
  { id: "kylling", label: "Kylling", ask: "3 middager med kylling" },
  { id: "kjott", label: "Kjøtt", ask: "3 middager med kjøtt (ikke kylling)" },
  { id: "vegetar", label: "Vegetar", ask: "3 vegetariske middager" },
] as const;

type SuggestCategory = (typeof SUGGEST_CATEGORIES)[number]["id"];

function dayPrompt(date: string, note: string | null | undefined, category: SuggestCategory) {
  const d = fromISO(date);
  const day = WEEKDAYS[(d.getDay() + 6) % 7].toLowerCase();
  const extra = note?.trim() ? ` (${note.trim().replace(/[.\s]+$/, "")})` : "";
  const ask = SUGGEST_CATEGORIES.find((c) => c.id === category)!.ask;
  return `Foreslå ${ask} til ${day} ${shortDate(d)}${extra} med Matplan, og lagre dem som forslag så jeg kan velge i appen.`;
}

/** Tekst til AI-en når familien vet hvilken rett de vil ha, f.eks. «pinnekjøtt». */
export function dishPrompt(date: string, dish: string, note?: string | null) {
  const d = fromISO(date);
  const day = WEEKDAYS[(d.getDay() + 6) % 7].toLowerCase();
  const extra = note?.trim() ? ` (${note.trim().replace(/[.\s]+$/, "")})` : "";
  return `Finn 3 oppskrifter på «${dish.trim()}» til ${day} ${shortDate(d)}${extra} på norske oppskriftssider med Matplan, og lagre dem som forslag så jeg kan velge i appen.`;
}

export function AiPlanPanel({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);
  const q = encodeURIComponent(prompt);

  async function copy() {
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={copy}
        className="flex w-full items-center gap-3 rounded-[1.375rem] bg-brand-50 p-4 text-left"
      >
        <span className="flex-1 text-brand-900">«{prompt}»</span>
        <span className="shrink-0 text-sm font-medium text-brand-700">{copied ? "Kopiert" : "Kopier"}</span>
      </button>
      <div className="grid grid-cols-2 gap-2">
        <a className="btn-primary text-center" href={`https://claude.ai/new?q=${q}`} target="_blank" rel="noreferrer">
          Åpne i Claude
        </a>
        <a className="btn-secondary text-center" href={`https://chatgpt.com/?q=${q}`} target="_blank" rel="noreferrer">
          Åpne i ChatGPT
        </a>
      </div>
      <Link href="/familie#tilkoblinger" className="block text-center text-sm font-medium text-brand-700">
        Første gang? Koble Matplan til AI-en din
      </Link>
    </div>
  );
}

/** Forslag til én dag: velg kategori (eller ingen), så følger den med i teksten til AI-en. */
export function DayAiPanel({ date, note }: { date: string; note?: string | null }) {
  const [category, setCategory] = useState<SuggestCategory>("ingen");
  const prompt = dayPrompt(date, note, category);
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-sm font-medium text-stone-600">Kategori</p>
        <Segmented
          options={SUGGEST_CATEGORIES.map((c) => [c.id, c.label] as const)}
          value={category}
          onChange={setCategory}
        />
      </div>
      {/* key: «Kopiert» nullstilles når teksten endres */}
      <AiPlanPanel key={prompt} prompt={prompt} />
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
          rettene deres, og forslagene dukker opp her i appen.
        </p>
        {children}
      </Sheet>
    </>
  );
}

