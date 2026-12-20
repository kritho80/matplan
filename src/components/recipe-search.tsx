"use client";

import { useState } from "react";
import { AiPlanPanel, dishPrompt } from "@/components/ai-plan";
import { isHttpUrl } from "@/lib/link-preview";

/** Norske oppskriftssider vi søker på (samme som AI-en bruker). */
const SITES = ["matprat.no", "godt.no", "tine.no", "meny.no"];

/**
 * Søk via Google begrenset til oppskriftssidene. Vi leser ikke søkeresultatene selv:
 * brukeren åpner søket, velger en oppskrift og limer lenken inn i Matplan.
 */
function searchUrl(query: string, sites: string[]) {
  const q = `${query} oppskrift ${sites.map((s) => `site:${s}`).join(" OR ")}`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

/**
 * «🔎 Finn oppskrift på nettet» i middagsskjemaet: søk på oppskriftssidene, lim inn lenken du valgte
 * (ingrediensene hentes da fra siden), eller be AI-en finne tre oppskrifter som forslag på dagen.
 */
export function RecipeSearch({
  query,
  date,
  dayNote,
  onLink,
}: {
  query: string;
  date: string;
  dayNote?: string;
  /** Lenken brukeren valgte – skjemaet henter oppskriften */
  onLink: (url: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [askAi, setAskAi] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const q = query.trim();
  if (!q) return null;

  async function paste() {
    setMsg(null);
    try {
      const text = (await navigator.clipboard.readText()).trim();
      const url = text.match(/https?:\/\/\S+/)?.[0];
      if (url && isHttpUrl(url)) {
        onLink(url);
        setOpen(false);
        return;
      }
      setMsg("Fant ingen lenke i utklippstavlen. Kopier lenken til oppskriften, eller lim den inn i feltet under.");
    } catch {
      setMsg("Fikk ikke lese utklippstavlen. Lim lenken inn i feltet «Lenke til oppskrift» under.");
    }
  }

  if (!open)
    return (
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2 text-sm font-medium text-brand-800 active:bg-brand-100"
        onClick={() => setOpen(true)}
      >
        🔎 Finn oppskrift på «{q}»
      </button>
    );

  return (
    <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50 p-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-brand-800">🔎 Oppskrift på «{q}»</span>
        <button type="button" className="text-sm text-stone-500 underline" onClick={() => setOpen(false)}>
          Lukk
        </button>
      </div>
      <ol className="space-y-3 text-sm text-stone-700">
        <li>
          <p className="mb-2">1. Søk og velg en oppskrift du liker:</p>
          <a
            className="btn-primary block text-center"
            href={searchUrl(q, SITES)}
            target="_blank"
            rel="noreferrer"
          >
            Søk på oppskriftssidene
          </a>
          <div className="mt-2 flex flex-wrap gap-2">
            {SITES.map((s) => (
              <a
                key={s}
                className="rounded-full border border-brand-200 bg-white px-3 py-1.5 text-xs font-medium text-brand-700 active:bg-brand-100"
                href={searchUrl(q, [s])}
                target="_blank"
                rel="noreferrer"
              >
                {s}
              </a>
            ))}
          </div>
        </li>
        <li>
          <p className="mb-2">2. Kopier lenken til oppskriften og kom tilbake hit:</p>
          <button type="button" className="btn-secondary w-full" onClick={paste}>
            📋 Lim inn lenken og hent ingrediensene
          </button>
          {msg && <p className="mt-1 text-xs text-red-600">{msg}</p>}
        </li>
      </ol>
      <div className="border-t border-brand-200 pt-2">
        <button
          type="button"
          className="btn-ghost w-full text-sm text-brand-700"
          onClick={() => setAskAi((v) => !v)}
        >
          🤖 Eller la AI-en finne 3 oppskrifter
        </button>
        {askAi && (
          <div className="mt-2">
            <AiPlanPanel prompt={dishPrompt(date, q, dayNote)} />
            <p className="mt-2 text-xs text-stone-500">
              Forslagene dukker opp som kort på dagen i menyen. Trykk «Velg» på den du vil ha.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
