"use client";

import { Icon } from "@/components/icon";
import { useState } from "react";
import Link from "next/link";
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

export function dayPrompt(date: string, note?: string | null) {
  const d = fromISO(date);
  const day = WEEKDAYS[(d.getDay() + 6) % 7].toLowerCase();
  const extra = note?.trim() ? ` (${note.trim().replace(/[.\s]+$/, "")})` : "";
  return `Foreslå 3 middager til ${day} ${shortDate(d)}${extra} med Matplan, og lagre dem som forslag så jeg kan velge i appen.`;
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

/** «✨ Planlegg med AI»-knapp som åpner et bunnark med ferdig tekst. */
export function AiPlanButton({
  prompt,
  label = "Planlegg med AI",
  className = "btn-tinted flex w-full items-center justify-center gap-2",
}: {
  prompt: string;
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
        <AiPlanPanel prompt={prompt} />
      </Sheet>
    </>
  );
}

