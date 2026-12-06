"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { WEEKDAYS, fromISO, shortDate } from "@/lib/dates";
import { DISH_KIND_LABEL, type Dish, type DishKind, type MealEntry, type ShoppingItem } from "@/lib/types";
import { parseItemLine } from "@/lib/items";
import { ProductThumb } from "@/components/product-thumb";
import { addIngredientsToList, toDraft, loadDishes, loadSharedDishes, matchDish, type IngredientDraft } from "@/lib/dishes";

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

  // Rettebanken
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [selected, setSelected] = useState<Dish | null>(null);
  const [selectedIngredients, setSelectedIngredients] = useState<IngredientDraft[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [saveToBank, setSaveToBank] = useState(false);
  const [bankKind, setBankKind] = useState<DishKind>("recipe");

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
      .select("*")
      .eq("meal_entry_id", meal.id)
      .order("created_at")
      .then(({ data }: { data: ShoppingItem[] | null }) => setItems(data ?? []));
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
    setSelectedIngredients((d.dish_ingredients ?? []).map((i) => ({ ...toDraft(i), include: true })));
    setShowSuggestions(false);
  }

  function unpick() {
    setSelected(null);
    setSelectedIngredients([]);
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

    if (selected) {
      const err = await addIngredientsToList(family.id, me.id, mealId!, selectedIngredients);
      if (err) return fail(err.message);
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
      const ingredients = [
        ...items.map((i) => ({ name: i.name, quantity: i.quantity, pantry: i.status === "have" })),
        ...lines.map((l) => ({ name: l.name, quantity: l.quantity, pantry: false })),
      ];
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
          {selectedIngredients.length > 0 ? (
            <>
              <p className="mb-1 text-xs text-stone-500">Dette legges på handlelisten:</p>
              <ul className="space-y-1">
                {selectedIngredients.map((ing, i) => (
                  <li key={i}>
                    <label className="flex items-center gap-3 rounded-lg bg-white px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-brand-600"
                        checked={ing.include !== false}
                        onChange={(e) =>
                          setSelectedIngredients((prev) => prev.map((p, idx) => (idx === i ? { ...p, include: e.target.checked } : p)))
                        }
                      />
                      {ing.product && <ProductThumb product={ing.product} size={28} />}
                      <span className="min-w-0 flex-1">
                        {ing.quantity && <span className="text-stone-500">{ing.quantity}{ing.product ? " ×" : ""} </span>}
                        {ing.name}
                      </span>
                      {ing.pantry && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-700">Har</span>}
                    </label>
                  </li>
                ))}
              </ul>
            </>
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
        <span className="label">{selected ? "Andre varer til handlelisten" : "Ingredienser til handlelisten"}</span>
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
          className="input min-h-20"
          placeholder={"Én vare per linje, f.eks.\n400 g kjøttdeig\nTacokrydder"}
          value={newItems}
          onChange={(e) => setNewItems(e.target.value)}
        />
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
