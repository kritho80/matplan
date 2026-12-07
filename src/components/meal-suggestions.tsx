"use client";

import { useState } from "react";
import { chooseSuggestion, clearSuggestions } from "@/lib/meal-suggestions";
import { dishEmoji } from "@/lib/dish-categories";
import type { MealSuggestion } from "@/lib/types";

/** Forslagskort fra AI på en dag: bilde, tittel, kilde · tid · porsjoner, lenke og «Velg». */
export function DaySuggestions({
  suggestions,
  memberId,
  onChanged,
  onAddOwn,
}: {
  suggestions: MealSuggestion[];
  memberId: string;
  onChanged: () => void;
  onAddOwn: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(s: MealSuggestion) {
    setBusy(s.id);
    setError(null);
    const err = await chooseSuggestion(s, memberId);
    setBusy(null);
    if (err) return setError(err);
    onChanged();
  }

  async function dismiss() {
    if (!suggestions[0]) return;
    setBusy("all");
    await clearSuggestions(suggestions[0].family_id, suggestions[0].date);
    setBusy(null);
    onChanged();
  }

  return (
    <div className="px-4 pt-1 pb-3">
      <p className="mb-2 text-xs font-semibold tracking-wide text-brand-700 uppercase">✨ Forslag fra AI – velg ett</p>
      <ul className="divide-y divide-stone-100">
        {suggestions.map((s) => {
          const meta = [s.source, s.minutes && `${s.minutes} min`, s.servings && `${s.servings} pers`]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={s.id} className="flex gap-3 py-3">
              {s.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={s.image_url}
                  alt=""
                  className="h-20 w-20 shrink-0 rounded-xl bg-stone-100 object-cover"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-3xl">
                  {dishEmoji(null, s.title, s.ingredients.map((i) => i.name)) ?? "🍽️"}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug">{s.title}</p>
                {meta && <p className="text-sm text-stone-500">{meta}</p>}
                {s.reason && <p className="mt-0.5 text-xs text-stone-500">{s.reason}</p>}
                <div className="mt-1.5 flex items-center gap-3">
                  <button
                    type="button"
                    className="btn-primary min-h-9 px-4 py-1.5 text-sm"
                    disabled={!!busy}
                    onClick={() => choose(s)}
                  >
                    {busy === s.id ? "Velger …" : "Velg"}
                  </button>
                  {s.recipe_url && (
                    <a
                      href={s.recipe_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm text-brand-700 underline"
                    >
                      Vis oppskrift ↗
                    </a>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-between pt-1 text-sm">
        <button type="button" className="btn-ghost -ml-2 text-stone-500" onClick={onAddOwn}>
          + Legg til selv
        </button>
        <button type="button" className="btn-ghost -mr-2 text-stone-500" disabled={!!busy} onClick={dismiss}>
          Fjern forslagene
        </button>
      </div>
    </div>
  );
}
