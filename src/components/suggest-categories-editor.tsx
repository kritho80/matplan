"use client";

import { useState } from "react";
import { useFamily } from "@/components/family-provider";
import { saveFamilySetting } from "@/lib/family-settings";
import { SUGGEST_CATEGORIES, suggestCategories, type SuggestCategoryId } from "@/lib/suggest-categories";

/** Slå av og på kategoriene familien kan velge mellom ved middagsforslag for én dag. */
export function SuggestCategoriesEditor() {
  const { family, isAdmin, reload } = useFamily();
  const [on, setOn] = useState<SuggestCategoryId[]>(() => suggestCategories(family).map((c) => c.id));
  const [error, setError] = useState<string | null>(null);

  async function toggle(id: SuggestCategoryId, checked: boolean) {
    const next = checked ? [...on, id] : on.filter((x) => x !== id);
    setOn(next);
    setError(null);
    const err = await saveFamilySetting(family.id, "suggestion_categories", next);
    if (err) {
      setOn((cur) => (checked ? cur.filter((x) => x !== id) : [...cur, id]));
      return setError(`Fikk ikke lagret: ${err}`);
    }
    reload();
  }

  return (
    <div className="card">
      <div className="px-4 pt-4 pb-1">
        <h3 className="font-medium">Kategorier ved forslag</h3>
        <p className="text-sm text-stone-500">
          Velg hva dere kan be om når AI-en foreslår middag til én dag.
          {!isAdmin && " Bare administrator kan endre."}
        </p>
      </div>
      <ul className="divide-y divide-stone-100 px-4">
        {SUGGEST_CATEGORIES.map((c) => (
          <li key={c.id}>
            <label className="flex min-h-12 items-center justify-between gap-3">
              {c.label}
              <input
                type="checkbox"
                className="switch"
                checked={on.includes(c.id)}
                disabled={!isAdmin}
                onChange={(e) => toggle(c.id, e.target.checked)}
              />
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="px-4 pb-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
