"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { WEEKDAYS, fromISO, shortDate } from "@/lib/dates";
import type { MealEntry, ShoppingItem } from "@/lib/types";
import { parseItemLine } from "@/lib/items";

type Props = {
  open: boolean;
  date: string;
  meal: MealEntry | null;
  onClose: () => void;
  onSaved: () => void;
};

export function MealSheet({ open, date, meal, onClose, onSaved }: Props) {
  const d = fromISO(date);
  const title = `${WEEKDAYS[(d.getDay() + 6) % 7]} ${shortDate(d)}`;
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open && <MealForm key={meal?.id ?? date} date={date} meal={meal} onSaved={onSaved} />}
    </Sheet>
  );
}

function MealForm({ date, meal, onSaved }: { date: string; meal: MealEntry | null; onSaved: () => void }) {
  const { family, me } = useFamily();
  const [title, setTitle] = useState(meal?.title ?? "");
  const [recipeUrl, setRecipeUrl] = useState(meal?.recipe_url ?? "");
  const [servings, setServings] = useState<number>(meal?.servings ?? family.default_servings);
  const [notes, setNotes] = useState(meal?.notes ?? "");
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [newItems, setNewItems] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!meal) return;
    getSupabase()
      .from("shopping_items")
      .select("*")
      .eq("meal_entry_id", meal.id)
      .order("created_at")
      .then(({ data }: { data: ShoppingItem[] | null }) => setItems(data ?? []));
  }, [meal]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const payload = {
      family_id: family.id,
      date,
      meal_type: "dinner" as const,
      title: title.trim(),
      recipe_url: recipeUrl.trim() || null,
      servings,
      notes: notes.trim() || null,
    };
    let mealId = meal?.id;
    if (meal) {
      const { error } = await supabase.from("meal_entries").update(payload).eq("id", meal.id);
      if (error) return fail(error.message);
    } else {
      const { data, error } = await supabase
        .from("meal_entries")
        .insert({ ...payload, created_by: me.id })
        .select("id")
        .single();
      if (error) return fail(error.message);
      mealId = data.id;
    }
    const lines = newItems
      .split("\n")
      .map(parseItemLine)
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (lines.length) {
      const { error } = await supabase.from("shopping_items").insert(
        lines.map((l) => ({ ...l, family_id: family.id, meal_entry_id: mealId, added_by: me.id })),
      );
      if (error) return fail(error.message);
    }
    setBusy(false);
    onSaved();
  }

  function fail(msg: string) {
    setBusy(false);
    setError(msg);
  }

  async function remove() {
    if (!meal) return;
    const removeItems = items.some((i) => i.status === "needed")
      ? confirm("Fjerne også varene som hører til middagen fra handlelisten?")
      : false;
    setBusy(true);
    const supabase = getSupabase();
    if (removeItems) await supabase.from("shopping_items").delete().eq("meal_entry_id", meal.id).eq("status", "needed");
    const { error } = await supabase.from("meal_entries").delete().eq("id", meal.id);
    if (error) return fail(error.message);
    setBusy(false);
    onSaved();
  }

  async function removeItem(id: string) {
    await getSupabase().from("shopping_items").delete().eq("id", id);
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div>
        <label className="label" htmlFor="title">
          Middag
        </label>
        <input
          id="title"
          className="input"
          required
          autoFocus={!meal}
          placeholder="F.eks. Taco"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <div>
          <label className="label" htmlFor="url">
            Lenke til oppskrift
          </label>
          <input
            id="url"
            className="input"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={recipeUrl}
            onChange={(e) => setRecipeUrl(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="servings">
            Porsjoner
          </label>
          <input
            id="servings"
            className="input"
            type="number"
            min={1}
            max={50}
            value={servings}
            onChange={(e) => setServings(Number(e.target.value))}
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="notes">
          Notat
        </label>
        <input id="notes" className="input" placeholder="Valgfritt" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <div>
        <span className="label">Ingredienser til handlelisten</span>
        {items.length > 0 && (
          <ul className="mb-2 divide-y divide-stone-100 rounded-xl border border-stone-200">
            {items.map((i) => (
              <li key={i.id} className="flex items-center justify-between px-3 py-2 text-sm">
                <span className={i.status !== "needed" ? "text-stone-400 line-through" : ""}>
                  {i.quantity && <span className="text-stone-500">{i.quantity} </span>}
                  {i.name}
                </span>
                <button type="button" className="btn-ghost -mr-2 py-1 text-stone-400" onClick={() => removeItem(i.id)} aria-label={`Fjern ${i.name}`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          className="input min-h-24"
          placeholder={"Én vare per linje, f.eks.\n400 g kjøttdeig\nTacokrydder\n2 stk paprika"}
          value={newItems}
          onChange={(e) => setNewItems(e.target.value)}
        />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        {meal && (
          <button type="button" className="btn-secondary text-red-600" onClick={remove} disabled={busy}>
            Slett
          </button>
        )}
        <button className="btn-primary flex-1" disabled={busy || !title.trim()}>
          {meal ? "Lagre" : "Legg til"}
        </button>
      </div>
    </form>
  );
}
