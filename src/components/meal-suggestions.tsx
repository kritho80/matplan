"use client";

import { Icon } from "@/components/icon";
import { useState } from "react";
import { chooseSuggestion, clearSuggestions } from "@/lib/meal-suggestions";
import { syncMeal } from "@/lib/week-sync";
import { useLinkPreview } from "@/lib/link-preview";
import { dishEmoji } from "@/lib/dish-categories";
import { RememberButton, useDishFavorites } from "@/components/dish-favorites";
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
  onChanged: (note?: string | null) => void;
  onAddOwn: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fav = useDishFavorites();
  // Varene til middagen du velger legges rett i handlelisten (kan slås av)
  const [addToList, setAddToList] = useState(true);

  async function remember(s: MealSuggestion) {
    const on = s.dish_id ? fav.isFavorite(s.dish_id) : fav.isLinkFavorite(s.recipe_url);
    setBusy(`fav:${s.id}`);
    setError(null);
    const err = s.dish_id
      ? await fav.toggle(s.dish_id, !on)
      : on
        ? await fav.forgetLink(s.recipe_url!)
        : await fav.rememberLink({ title: s.title, url: s.recipe_url! });
    setBusy(null);
    if (err) setError(err);
  }

  async function choose(s: MealSuggestion) {
    setBusy(s.id);
    setError(null);
    // Husket lenke: middagen kobles til retten i forslagsbanken
    const linked = !s.dish_id && s.recipe_url ? fav.favorites.find((d) => d.url === s.recipe_url && d.family_id === s.family_id) : undefined;
    const res = await chooseSuggestion(linked ? { ...s, dish_id: linked.id } : s, memberId);
    if ("error" in res) {
      setBusy(null);
      return setError(res.error);
    }
    let note = res.note;
    if (addToList) {
      const err = await syncMeal(s.family_id, memberId, res.mealId, s.date);
      if (err) note = `Middagen er lagt inn, men varene kom ikke i handlelisten: ${err}`;
    }
    setBusy(null);
    onChanged(note);
  }

  async function dismiss() {
    if (!suggestions[0]) return;
    setBusy("all");
    await clearSuggestions(suggestions[0].family_id, suggestions[0].date);
    setBusy(null);
    onChanged();
  }

  return (
    <div className="pt-2 pr-4 pb-2">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-brand-700"><Icon name="sparkles" size={16} /> Velg ett av forslagene</p>
      <ul className="divide-y divide-stone-100">
        {suggestions.map((s) => (
          <SuggestionCard
            key={s.id}
            s={s}
            busy={busy}
            onChoose={() => choose(s)}
            remembered={s.dish_id ? fav.isFavorite(s.dish_id) : fav.isLinkFavorite(s.recipe_url)}
            onRemember={s.dish_id || s.recipe_url ? () => remember(s) : undefined}
          />
        ))}
      </ul>
      <label className="flex min-h-11 items-center gap-3 text-sm text-stone-700">
        <input
          type="checkbox"
          className="switch order-last ml-auto"
          checked={addToList}
          onChange={(e) => setAddToList(e.target.checked)}
        />
        Legg varene i handlelisten når jeg velger
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-between pt-1 text-sm">
        <button type="button" className="btn-ghost -ml-2 text-stone-500" onClick={onAddOwn}>
          Legg til selv
        </button>
        <button type="button" className="btn-ghost -mr-2 text-stone-500" disabled={!!busy} onClick={dismiss}>
          Fjern forslagene
        </button>
      </div>
    </div>
  );
}

function SuggestionCard({
  s,
  busy,
  onChoose,
  remembered,
  onRemember,
}: {
  s: MealSuggestion;
  busy: string | null;
  onChoose: () => void;
  remembered: boolean;
  onRemember?: () => void;
}) {
  // Bilde, tid og porsjoner hentes fra oppskriftssiden når kortet vises – vi lagrer dem ikke
  const preview = useLinkPreview(s.recipe_url);

  const source = s.source === "Rettebanken" ? s.source : (preview?.source ?? s.source);
  const meta = [source, preview?.minutes && `${preview.minutes} min`, preview?.servings && `${preview.servings} pers`]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="flex gap-3 py-3">
      {preview?.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview.image}
          alt=""
          className="h-20 w-20 shrink-0 rounded-xl bg-stone-100 object-cover"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-3xl">
          {dishEmoji(null, s.title) ?? "🍽️"}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-semibold">{s.title}</p>
        {meta && <p className="text-sm text-stone-500">{meta}</p>}
        {s.reason && <p className="mt-0.5 text-xs text-stone-500">{s.reason}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            className="btn-primary px-5 py-1.5 text-sm"
            disabled={!!busy}
            onClick={onChoose}
          >
            {busy === s.id ? "Henter …" : "Velg"}
          </button>
          {s.recipe_url && (
            <a href={s.recipe_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-700">
              Vis oppskrift <Icon name="external" size={14} />
            </a>
          )}
          {onRemember && <RememberButton on={remembered} busy={busy === `fav:${s.id}`} onToggle={onRemember} />}
        </div>
      </div>
    </li>
  );
}
