"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/client";
import {
  DISH_CATEGORY_BY_ID,
  dishEmoji,
  guessDishCategory,
  isDishCategory,
} from "@/lib/dish-categories";
import { RecipeImportButton } from "@/components/recipe-import-button";
import { recipeDrafts } from "@/lib/recipes";
import { importDishImage } from "@/lib/images";
import { fetchAiSuggestions, loadAiKeyHint, type AiSuggestion } from "@/lib/ai";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { WEEKDAYS, addDays, fromISO, shortDate, toISO } from "@/lib/dates";
import { suggestDishes, type NearbyMeal, type Suggestion } from "@/lib/suggest";
import {
  DISH_KIND_LABEL,
  type Dish,
  type DishKind,
  type MealEntry,
  type MealIngredient,
} from "@/lib/types";
import { IngredientEditor } from "@/components/ingredient-editor";
import { isStaple, loadStaples } from "@/lib/staples";
import type { FamilyStaple } from "@/lib/types";
import {
  ingredientToDraft,
  toDraft,
  loadDishes,
  loadSharedDishes,
  matchDish,
  type IngredientDraft,
} from "@/lib/dishes";

type Props = {
  open: boolean;
  date: string;
  meal: MealEntry | null;
  onClose: () => void;
  onSaved: () => void;
  /** Start flytting av middagen til en annen dag */
  onMove?: () => void;
};

export function MealSheet({
  open,
  date,
  meal,
  onClose,
  onSaved,
  onMove,
}: Props) {
  const d = fromISO(date);
  const title = `${WEEKDAYS[(d.getDay() + 6) % 7]} ${shortDate(d)}`;
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open && (
        <MealForm
          key={meal?.id ?? date}
          date={date}
          meal={meal}
          onSaved={onSaved}
          onMove={onMove}
        />
      )}
    </Sheet>
  );
}

function MealForm({
  date,
  meal,
  onSaved,
  onMove,
}: {
  date: string;
  meal: MealEntry | null;
  onSaved: () => void;
  onMove?: () => void;
}) {
  const { family, me, members } = useFamily();
  const [title, setTitle] = useState(meal?.title ?? "");
  const [recipeUrl, setRecipeUrl] = useState(meal?.recipe_url ?? "");
  const [servings, setServings] = useState<number>(
    meal?.servings ?? family.default_servings,
  );
  const [notes, setNotes] = useState(meal?.notes ?? "");
  // Varene som hører til middagen. Linjer med ingredientId er lagret på middagen fra før.
  const [lines, setLinesState] = useState<IngredientDraft[]>([]);
  // Slik ingrediensene er lagret nå (for å finne hva som er endret når vi lagrer)
  const saved = useRef(new Map<string, MealIngredient>());
  const [staples, setStaples] = useState<FamilyStaple[] | null>(null);

  // Nye linjer som er basisvarer merkes «Har» (kan endres før lagring)
  function setLines(
    next: IngredientDraft[] | ((prev: IngredientDraft[]) => IngredientDraft[]),
  ) {
    setLinesState((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      return value.map((l) =>
        l.stapleChecked && l.key
          ? l
          : {
              ...l,
              key: l.key ?? crypto.randomUUID(),
              stapleChecked: true,
              pantry: l.stapleChecked
                ? l.pantry
                : l.pantry || (!l.ingredientId && isStaple(staples ?? [], l)),
            },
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
    Promise.all([loadDishes(family.id), loadSharedDishes(family.id)]).then(
      ([mine, shared]) => {
        const copied = new Set(mine.map((d) => d.copied_from).filter(Boolean));
        setDishes([...mine, ...shared.filter((d) => !copied.has(d.id))]);
      },
    );
  }, [family.id]);

  useEffect(() => {
    if (!meal) return;
    getSupabase()
      .from("meal_ingredients")
      .select("*, product:products(*)")
      .eq("meal_entry_id", meal.id)
      .order("position")
      .then(({ data }: { data: MealIngredient[] | null }) => {
        saved.current = new Map((data ?? []).map((i) => [i.id, i]));
        setLinesState((prev) => [
          ...(data ?? []).map((i) => ({
            ...ingredientToDraft(i),
            stapleChecked: true,
            key: i.id,
          })),
          ...prev.filter((l) => !l.ingredientId),
        ]);
      });
  }, [meal]);

  const suggestions = useMemo(() => {
    if (selected) return [];
    const q = title.trim();
    return (
      q
        ? dishes.filter((d) => matchDish(d, q))
        : dishes.filter((d) => d.family_id === family.id)
    ).slice(0, 8);
  }, [dishes, title, selected, family.id]);

  // 🤖 AI-forslag (bare når familien har lagt inn egen nøkkel)
  const [aiHint, setAiHint] = useState<string | null | false>(false);
  const [aiIdeas, setAiIdeas] = useState<AiSuggestion[] | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCategory, setAiCategory] = useState<string | null>(null);
  // Bilde hentet fra en oppskriftslenke (lagres på retten hvis den legges i Retter)
  const [importedImage, setImportedImage] = useState<string | null>(null);
  useEffect(() => {
    loadAiKeyHint(family.id).then(setAiHint);
  }, [family.id]);
  async function askAi() {
    setAiBusy(true);
    setAiError(null);
    const res = await fetchAiSuggestions(family.id, date);
    setAiBusy(false);
    if (res.error || !res.suggestions)
      setAiError(res.error ?? "Fikk ingen forslag.");
    else setAiIdeas(res.suggestions);
  }
  function pickAi(a: AiSuggestion) {
    if (selected) unpick();
    setTitle(a.name);
    setAiCategory(a.category);
    setLines((prev) => [
      ...prev.filter((l) => !l.fromAi),
      ...a.ingredients.map((i) => ({
        name: i.name,
        quantity: i.quantity || null,
        pantry: false,
        fromAi: true,
      })),
    ]);
    setSaveToBank(true);
    setBankKind("recipe");
    setIdeas(null);
  }

  // ✨ Forslag fra rettebanken
  const [ideas, setIdeas] = useState<Suggestion[] | null>(null);
  const [shownIdeas, setShownIdeas] = useState<Set<string>>(new Set());
  const nearby = useRef<NearbyMeal[] | null>(null);
  async function showIdeas(exclude: Set<string>) {
    if (!nearby.current) {
      const d0 = fromISO(date);
      const { data } = await getSupabase()
        .from("meal_entries")
        .select("date,title,dish_id,dish:dishes(category)")
        .eq("family_id", family.id)
        .eq("meal_type", "dinner")
        .gte("date", toISO(addDays(d0, -14)))
        .lte("date", toISO(addDays(d0, 14)));
      nearby.current = ((data as NearbyMeal[]) ?? []).filter(
        (m) => !meal || m.date !== date,
      );
    }
    let list = suggestDishes({
      dishes,
      date,
      nearby: nearby.current,
      members,
      familyId: family.id,
      exclude,
    });
    // Gått tom: begynn på nytt
    if (!list.length && exclude.size) {
      exclude = new Set();
      list = suggestDishes({
        dishes,
        date,
        nearby: nearby.current,
        members,
        familyId: family.id,
      });
    }
    setShownIdeas(exclude);
    setIdeas(list);
    setShowSuggestions(false);
  }

  const linkedDish = meal?.dish_id
    ? dishes.find((d) => d.id === meal.dish_id)
    : undefined;

  function pick(d: Dish) {
    setSelected(d);
    setTitle(d.name);
    setRecipeUrl(d.url ?? "");
    if (d.servings) setServings(d.servings);
    // Rettens ingredienser blir egne linjer (fjern det du ikke trenger, eller trykk «Har»)
    setLines((prev) => [
      ...prev.filter((l) => l.fromDish === undefined),
      ...(d.dish_ingredients ?? []).map((i) => ({
        ...toDraft(i),
        fromDish: d.id,
      })),
    ]);
    setShowSuggestions(false);
  }

  function unpick() {
    if (selected)
      setLines((prev) => prev.filter((l) => l.fromDish !== selected.id));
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
      const { error } = await supabase
        .from("meal_entries")
        .update(payload)
        .eq("id", meal.id);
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

    const err = await saveIngredients(mealId!);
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
          image_url: importedImage,
          category:
            (isDishCategory(aiCategory) ? aiCategory : null) ??
            guessDishCategory(
              title,
              lines.map((l) => l.name),
            ),
          created_by: me.id,
        })
        .select("id")
        .single();
      if (error) return fail(error.message);
      const ingredients = lines
        .filter((l) => l.name.trim())
        .map((l) => ({
          name: l.name.trim(),
          quantity: l.quantity?.trim() || null,
          pantry: l.pantry,
          product_id: l.product_id ?? null,
        }));
      if (ingredients.length) {
        const { error: e2 } = await supabase.from("dish_ingredients").insert(
          ingredients.map((i, position) => ({
            ...i,
            position,
            dish_id: dish.id,
            family_id: family.id,
          })),
        );
        if (e2) return fail(e2.message);
      }
      await supabase
        .from("meal_entries")
        .update({ dish_id: dish.id })
        .eq("id", mealId);
    }

    setBusy(false);
    onSaved();
  }

  /** Lagrer ingrediensene på middagen: nye legges til, endrede oppdateres, fjernede slettes. */
  async function saveIngredients(mealId: string): Promise<string | null> {
    const supabase = getSupabase();
    const current = lines.filter((l) => l.name.trim());
    const keep = new Set(current.map((l) => l.ingredientId).filter(Boolean));
    const removed = [...saved.current.keys()].filter((id) => !keep.has(id));
    if (removed.length) {
      const { error } = await supabase
        .from("meal_ingredients")
        .delete()
        .in("id", removed);
      if (error) return error.message;
    }
    for (const [position, l] of current.entries()) {
      const row = {
        name: l.name.trim(),
        quantity: l.quantity?.trim() || null,
        product_id: l.product_id ?? null,
        pantry: l.pantry,
        position,
      };
      const o = l.ingredientId ? saved.current.get(l.ingredientId) : undefined;
      if (o) {
        if (
          o.name === row.name &&
          o.quantity === row.quantity &&
          o.product_id === row.product_id &&
          o.pantry === row.pantry &&
          o.position === position
        )
          continue;
        const { error } = await supabase
          .from("meal_ingredients")
          .update(row)
          .eq("id", o.id);
        if (error) return error.message;
      } else {
        const { error } = await supabase
          .from("meal_ingredients")
          .insert({ ...row, family_id: family.id, meal_entry_id: mealId });
        if (error) return error.message;
      }
    }
    return null;
  }

  function fail(msg: string) {
    setBusy(false);
    setError(msg);
  }

  async function remove() {
    if (!meal) return;
    setBusy(true);
    const supabase = getSupabase();
    // Varer fra middagen som ikke er handlet ennå, tas ut av handlelisten
    await supabase
      .from("shopping_items")
      .delete()
      .eq("meal_entry_id", meal.id)
      .neq("status", "bought");
    const { error } = await supabase
      .from("meal_entries")
      .delete()
      .eq("id", meal.id);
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
        <div className="flex gap-2">
          <input
            id="title"
            className="input min-w-0 flex-1"
            required
            autoFocus={!meal}
            autoComplete="off"
            placeholder={
              dishes.length ? "Søk i rettene eller skriv en ny" : "F.eks. Taco"
            }
            value={title}
            onFocus={() => !meal && setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            onChange={(e) => {
              setTitle(e.target.value);
              if (selected) unpick();
              setShowSuggestions(true);
            }}
          />
          <button
            type="button"
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border text-xl ${ideas ? "border-brand-500 bg-brand-50" : "border-stone-200 bg-white"} active:bg-brand-50`}
            onClick={() => (ideas ? setIdeas(null) : showIdeas(new Set()))}
            aria-label="Foreslå en middag"
            title="Foreslå en middag"
          >
            ✨
          </button>
        </div>
        {ideas && (
          <div className="mt-2 rounded-xl border border-brand-200 bg-brand-50/60 p-2">
            {ideas.length === 0 ? (
              <p className="p-2 text-sm text-stone-500">
                Fant ingen forslag. Legg inn flere retter i Retter, så får du
                bedre forslag.
              </p>
            ) : (
              <ul className="space-y-1">
                {ideas.map(({ dish: d, reason }) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 rounded-lg bg-white px-3 py-2.5 text-left shadow-sm active:bg-stone-50"
                      onClick={() => {
                        pick(d);
                        setIdeas(null);
                      }}
                    >
                      <span className="text-xl" aria-hidden>
                        {dishEmoji(
                          d.category,
                          d.name,
                          (d.dish_ingredients ?? []).map((i) => i.name),
                        ) ?? (d.kind === "ready_meal" ? "📦" : "🍳")}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {d.name}
                        </span>
                        <span className="block text-xs text-stone-500">
                          {reason}
                          {d.family_id !== family.id && " · 🌍"}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="btn-ghost mt-1 w-full text-sm text-brand-700"
              onClick={() =>
                showIdeas(
                  new Set([
                    ...shownIdeas,
                    ...(ideas ?? []).map((i) => i.dish.id),
                  ]),
                )
              }
            >
              ↻ Nye forslag
            </button>
            {aiHint !== false && (
              <div className="mt-2 border-t border-brand-200 pt-2">
                {aiIdeas && aiIdeas.length > 0 && (
                  <ul className="mb-1 space-y-1">
                    {aiIdeas.map((a) => (
                      <li key={a.name}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-3 rounded-lg bg-white px-3 py-2.5 text-left shadow-sm active:bg-stone-50"
                          onClick={() => pickAi(a)}
                        >
                          <span className="text-xl" aria-hidden>
                            {isDishCategory(a.category)
                              ? DISH_CATEGORY_BY_ID[a.category].emoji
                              : "🍽️"}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{a.name}</span>
                            <span className="block text-xs text-stone-500">
                              {a.why} · ca. {a.minutes} min ·{" "}
                              {a.ingredients.length} varer
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full bg-violet-100 px-1.5 text-[10px] font-semibold text-violet-800 uppercase">
                            AI
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {aiError && (
                  <p className="px-2 py-1 text-sm text-red-600">{aiError}</p>
                )}
                <button
                  type="button"
                  className="btn-secondary w-full text-sm"
                  onClick={askAi}
                  disabled={aiBusy}
                >
                  {aiBusy
                    ? "AI tenker …"
                    : aiIdeas
                      ? "🤖 Nye AI-forslag"
                      : "🤖 Spør AI om nye retter"}
                </button>
              </div>
            )}
          </div>
        )}
        {showSuggestions && suggestions.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-xl border border-stone-200 bg-white shadow-lg">
            {!title.trim() && (
              <li className="px-4 pt-2 text-xs font-semibold text-stone-400 uppercase">
                Mest brukt
              </li>
            )}
            {suggestions.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-stone-50"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(d)}
                >
                  <span aria-hidden>
                    {d.kind === "ready_meal" ? "📦" : "🍳"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{d.name}</span>
                    <span className="block text-xs text-stone-400">
                      {DISH_KIND_LABEL[d.kind]} ·{" "}
                      {(d.dish_ingredients ?? []).length} varer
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
            Fra rettebanken: {DISH_KIND_LABEL[linkedDish.kind].toLowerCase()} «
            {linkedDish.name}»
          </p>
        )}
      </div>

      {selected && (
        <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold text-brand-700">
              {selected.kind === "ready_meal" ? "📦" : "🍳"}{" "}
              {DISH_KIND_LABEL[selected.kind]} fra{" "}
              {selected.family_id === family.id
                ? "rettebanken"
                : "fellesbanken"}
            </span>
            <button
              type="button"
              className="text-sm text-stone-500 underline"
              onClick={unpick}
            >
              Fjern
            </button>
          </div>
          {(selected.dish_ingredients ?? []).length > 0 ? (
            <p className="text-xs text-stone-500">
              Ingrediensene er lagt til under. Fjern det du ikke trenger, eller
              trykk «Har».
            </p>
          ) : (
            <p className="text-sm text-stone-500">
              Retten har ingen ingredienser ennå.{" "}
              <Link href="/retter" className="underline">
                Legg dem til i Retter
              </Link>
              .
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
          {!selected && (
            <RecipeImportButton
              url={recipeUrl}
              onImported={async (r) => {
                setTitle(r.name);
                setRecipeUrl(r.url);
                if (r.servings) setServings(r.servings);
                setAiCategory(null);
                setLines((prev) => [
                  ...prev.filter((l) => !l.fromAi),
                  ...recipeDrafts(r).map((d) => ({ ...d, fromAi: true })),
                ]);
                if (!meal?.dish_id) {
                  setSaveToBank(true);
                  setBankKind("recipe");
                }
                if (r.image) {
                  const img = await importDishImage(family.id, r.image);
                  if ("url" in img) setImportedImage(img.url);
                }
              }}
            />
          )}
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
        <input
          id="notes"
          className="input"
          placeholder="Valgfritt"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <span className="label">Ingredienser</span>
        </div>
        <IngredientEditor
          value={lines}
          onChange={setLines}
          isBasis={(l) => !!staples && isStaple(staples, l)}
        />
        <p className="mt-1 text-xs text-stone-400">
          Varene legges i handlelisten når du trykker «Legg i handlelisten» på
          uken.
        </p>
      </div>

      {!selected && !meal?.dish_id && (
        <div className="rounded-xl border border-stone-200 p-3">
          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="h-5 w-5 accent-brand-600"
              checked={saveToBank}
              onChange={(e) => setSaveToBank(e.target.checked)}
            />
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
          <button
            type="button"
            className="btn-secondary text-red-600"
            onClick={remove}
            disabled={busy}
          >
            Slett
          </button>
        )}
        {meal && onMove && (
          <button
            type="button"
            className="btn-secondary"
            onClick={onMove}
            disabled={busy}
          >
            Flytt
          </button>
        )}
        <button className="btn-primary flex-1" disabled={busy || !title.trim()}>
          {meal ? "Lagre" : "Legg til"}
        </button>
      </div>
    </form>
  );
}
