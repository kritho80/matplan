"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { WEEKDAYS, fromISO, shortDate } from "@/lib/dates";
import { DISH_KIND_LABEL, type Dish, type DishKind, type ItemStatus, type MealEntry, type ShoppingItem } from "@/lib/types";
import { IngredientEditor } from "@/components/ingredient-editor";
import { itemCategory } from "@/lib/products";
import { isStaple, loadStaples } from "@/lib/staples";
import type { FamilyStaple } from "@/lib/types";
import { itemToDraft, toDraft, loadDishes, loadSharedDishes, matchDish, type IngredientDraft } from "@/lib/dishes";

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
  // Varene som hører til middagen. Linjer med itemId ligger allerede på handlelisten.
  const [original, setOriginal] = useState<ShoppingItem[]>([]);
  const [lines, setLinesState] = useState<IngredientDraft[]>([]);
  const [staples, setStaples] = useState<FamilyStaple[]>([]);

  // Nye linjer som er basisvarer merkes «Har» (kan endres før lagring)
  function setLines(next: IngredientDraft[] | ((prev: IngredientDraft[]) => IngredientDraft[])) {
    setLinesState((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      return value.map((l) =>
        l.stapleChecked ? l : { ...l, stapleChecked: true, pantry: l.pantry || (!l.itemId && isStaple(staples, l)) },
      );
    });
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Rettebanken
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [selected, setSelected] = useState<Dish | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [saveToBank, setSaveToBank] = useState(false);
  const [bankKind, setBankKind] = useState<DishKind>("recipe");

  useEffect(() => {
    loadStaples(family.id).then(setStaples);
  }, [family.id]);

  useEffect(() => {
    // Egne retter først, så fellesbanken (uten retter vi allerede har kopiert)
    Promise.all([loadDishes(family.id), loadSharedDishes(family.id)]).then(([mine, shared]) => {
      const copied = new Set(mine.map((d) => d.copied_from).filter(Boolean));
      setDishes([...mine, ...shared.filter((d) => !copied.has(d.id))]);
    });
  }, [family.id]);

  useEffect(() => {
    if (!meal) return;
    getSupabase()
      .from("shopping_items")
      .select("*, product:products(*)")
      .eq("meal_entry_id", meal.id)
      .order("created_at")
      .then(({ data }: { data: ShoppingItem[] | null }) => {
        setOriginal(data ?? []);
        setLinesState((prev) => [...(data ?? []).map(itemToDraft), ...prev.filter((l) => !l.itemId)]);
      });
  }, [meal]);

  const suggestions = useMemo(() => {
    if (selected) return [];
    const q = title.trim();
    return (q ? dishes.filter((d) => matchDish(d, q)) : dishes.filter((d) => d.family_id === family.id)).slice(0, 8);
  }, [dishes, title, selected, family.id]);

  const linkedDish = meal?.dish_id ? dishes.find((d) => d.id === meal.dish_id) : undefined;

  function pick(d: Dish) {
    setSelected(d);
    setTitle(d.name);
    setRecipeUrl(d.url ?? "");
    if (d.servings) setServings(d.servings);
    // Rettens ingredienser blir egne linjer (fjern det du ikke trenger, eller trykk «Har»)
    setLines((prev) => [...prev.filter((l) => l.itemId || l.fromDish === undefined), ...(d.dish_ingredients ?? []).map((i) => ({ ...toDraft(i), fromDish: d.id }))]);
    setShowSuggestions(false);
  }

  function unpick() {
    if (selected) setLines((prev) => prev.filter((l) => l.fromDish !== selected.id));
    setSelected(null);
    setRecipeUrl("");
  }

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
      ...(selected ? { dish_id: selected.id } : {}),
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

    const err = await syncItems(mealId!);
    if (err) return fail(err);

    // Lagre som ny rett i banken med ingrediensene som hører til middagen
    if (saveToBank && !selected && !meal?.dish_id) {
      const { data: dish, error } = await supabase
        .from("dishes")
        .insert({
          family_id: family.id,
          name: title.trim(),
          kind: bankKind,
          url: recipeUrl.trim() || null,
          servings,
          created_by: me.id,
        })
        .select("id")
        .single();
      if (error) return fail(error.message);
      const ingredients = lines
        .filter((l) => l.name.trim())
        .map((l) => ({ name: l.name.trim(), quantity: l.quantity?.trim() || null, pantry: l.pantry, product_id: l.product_id ?? null }));
      if (ingredients.length) {
        const { error: e2 } = await supabase
          .from("dish_ingredients")
          .insert(ingredients.map((i, position) => ({ ...i, position, dish_id: dish.id, family_id: family.id })));
        if (e2) return fail(e2.message);
      }
      await supabase.from("meal_entries").update({ dish_id: dish.id }).eq("id", mealId);
    }

    setBusy(false);
    onSaved();
  }

  /** Lagrer linjene mot handlelisten: nye legges til, endrede oppdateres, fjernede slettes. */
  async function syncItems(mealId: string): Promise<string | null> {
    const supabase = getSupabase();
    const keep = new Set(lines.map((l) => l.itemId).filter(Boolean));
    const removed = original.filter((o) => !keep.has(o.id)).map((o) => o.id);
    if (removed.length) {
      const { error } = await supabase.from("shopping_items").delete().in("id", removed);
      if (error) return error.message;
    }
    const byId = new Map(original.map((o) => [o.id, o]));
    for (const l of lines) {
      if (!l.itemId) continue;
      const o = byId.get(l.itemId);
      if (!o) continue;
      const status: ItemStatus = l.pantry ? "have" : o.status === "have" ? "needed" : o.status;
      const name = l.name.trim() || o.name;
      const quantity = l.quantity?.trim() || null;
      if (name === o.name && quantity === o.quantity && status === o.status && (l.product_id ?? null) === o.product_id) continue;
      const patch = {
        name,
        quantity,
        status,
        product_id: l.product_id ?? null,
        ...(status !== o.status ? { checked_by: status === "needed" ? null : me.id, checked_at: status === "needed" ? null : new Date().toISOString() } : {}),
      };
      const { error } = await supabase.from("shopping_items").update(patch).eq("id", l.itemId);
      if (error) return error.message;
    }
    const fresh = lines
      .filter((l) => !l.itemId && l.name.trim())
      .map((l) => ({
        family_id: family.id,
        meal_entry_id: mealId,
        name: l.name.trim(),
        quantity: l.quantity?.trim() || null,
        product_id: l.product_id ?? null,
        category: itemCategory(l.name, l.product),
        status: (l.pantry ? "have" : "needed") as ItemStatus,
        added_by: me.id,
      }));
    if (fresh.length) {
      const { error } = await supabase.from("shopping_items").insert(fresh);
      if (error) return error.message;
    }
    return null;
  }

  function fail(msg: string) {
    setBusy(false);
    setError(msg);
  }

  async function remove() {
    if (!meal) return;
    const removeItems = original.some((i) => i.status === "needed")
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

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="relative">
        <label className="label" htmlFor="title">
          Middag
        </label>
        <input
          id="title"
          className="input"
          required
          autoFocus={!meal}
          autoComplete="off"
          placeholder={dishes.length ? "Søk i rettene eller skriv en ny" : "F.eks. Taco"}
          value={title}
          onFocus={() => !meal && setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
          onChange={(e) => {
            setTitle(e.target.value);
            if (selected) unpick();
            setShowSuggestions(true);
          }}
        />
        {showSuggestions && suggestions.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-xl border border-stone-200 bg-white shadow-lg">
            {!title.trim() && <li className="px-4 pt-2 text-xs font-semibold text-stone-400 uppercase">Mest brukt</li>}
            {suggestions.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-stone-50"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(d)}
                >
                  <span aria-hidden>{d.kind === "ready_meal" ? "📦" : "🍳"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{d.name}</span>
                    <span className="block text-xs text-stone-400">
                      {DISH_KIND_LABEL[d.kind]} · {(d.dish_ingredients ?? []).length} varer
                      {d.family_id !== family.id && " · 🌍 Fellesbanken"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {meal && linkedDish && (
          <p className="mt-1 text-xs text-stone-500">
            Fra rettebanken: {DISH_KIND_LABEL[linkedDish.kind].toLowerCase()} «{linkedDish.name}»
          </p>
        )}
      </div>

      {selected && (
        <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold text-brand-700">
              {selected.kind === "ready_meal" ? "📦" : "🍳"} {DISH_KIND_LABEL[selected.kind]} fra{" "}
              {selected.family_id === family.id ? "rettebanken" : "fellesbanken"}
            </span>
            <button type="button" className="text-sm text-stone-500 underline" onClick={unpick}>
              Fjern
            </button>
          </div>
          {(selected.dish_ingredients ?? []).length > 0 ? (
            <p className="text-xs text-stone-500">Ingrediensene er lagt til under. Fjern det du ikke trenger, eller trykk «Har».</p>
          ) : (
            <p className="text-sm text-stone-500">
              Retten har ingen ingredienser ennå. <Link href="/retter" className="underline">Legg dem til i Retter</Link>.
            </p>
          )}
        </div>
      )}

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
        <IngredientEditor value={lines} onChange={setLines} />
        {lines.some((l) => l.status === "bought") && <p className="mt-1 text-xs text-stone-400">Varer som allerede er handlet beholder statusen sin.</p>}
      </div>

      {!selected && !meal?.dish_id && (
        <div className="rounded-xl border border-stone-200 p-3">
          <label className="flex items-center gap-3 text-sm font-medium">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={saveToBank} onChange={(e) => setSaveToBank(e.target.checked)} />
            Lagre i rettebanken
          </label>
          {saveToBank && (
            <div className="mt-3 grid grid-cols-2 rounded-xl bg-stone-200 p-1 text-sm font-medium">
              {(["recipe", "ready_meal"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`rounded-lg py-1.5 ${bankKind === k ? "bg-white shadow-sm" : "text-stone-600"}`}
                  onClick={() => setBankKind(k)}
                >
                  {DISH_KIND_LABEL[k]}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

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
