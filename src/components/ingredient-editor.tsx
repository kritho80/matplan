"use client";

import { useState } from "react";
import { parseItemLine } from "@/lib/items";
import type { IngredientDraft } from "@/lib/dishes";

/** Redigerbar ingrediensliste: mengde, navn og «har vanligvis». Lim inn flere linjer på én gang. */
export function IngredientEditor({
  value,
  onChange,
  firstLabel,
}: {
  value: IngredientDraft[];
  onChange: (v: IngredientDraft[]) => void;
  firstLabel?: string;
}) {
  const [bulk, setBulk] = useState("");

  function update(i: number, patch: Partial<IngredientDraft>) {
    onChange(value.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }

  function addBulk() {
    const parsed = bulk
      .split("\n")
      .map(parseItemLine)
      .filter((x): x is NonNullable<typeof x> => !!x)
      .map((p) => ({ name: p.name, quantity: p.quantity, pantry: false }));
    if (parsed.length) onChange([...value.filter((r) => r.name.trim()), ...parsed]);
    setBulk("");
  }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
          {value.map((row, i) => (
            <li key={i} className="flex items-center gap-2 px-2 py-1.5">
              <input
                className="w-20 shrink-0 rounded-lg px-2 py-2 text-sm text-stone-600 outline-none focus:bg-stone-50"
                placeholder="Mengde"
                value={row.quantity ?? ""}
                onChange={(e) => update(i, { quantity: e.target.value })}
                aria-label="Mengde"
              />
              <input
                className="min-w-0 flex-1 rounded-lg px-2 py-2 outline-none focus:bg-stone-50"
                placeholder={i === 0 && firstLabel ? firstLabel : "Ingrediens"}
                value={row.name}
                onChange={(e) => update(i, { name: e.target.value })}
                aria-label="Ingrediens"
              />
              <button
                type="button"
                onClick={() => update(i, { pantry: !row.pantry })}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${
                  row.pantry ? "border-sky-500 bg-sky-50 text-sky-700" : "border-stone-200 text-stone-400"
                }`}
                title="Har vanligvis – legges på handlelisten som «Har»"
              >
                Har vanligvis
              </button>
              <button
                type="button"
                className="shrink-0 px-1 text-stone-400"
                onClick={() => onChange(value.filter((_, idx) => idx !== i))}
                aria-label={`Fjern ${row.name}`}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        className="input min-h-20"
        placeholder={"Legg til ingredienser, én per linje:\n400 g kjøttdeig\n100 g revet ost"}
        value={bulk}
        onChange={(e) => setBulk(e.target.value)}
        onBlur={addBulk}
      />
      {bulk.trim() && (
        <button type="button" className="btn-secondary w-full py-2 text-sm" onClick={addBulk}>
          Legg til i listen
        </button>
      )}
    </div>
  );
}
