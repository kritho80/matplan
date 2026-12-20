"use client";

import { StarRating, useRatings } from "@/components/star-rating";
import { DishThumb, RecipeLinkCard } from "@/components/recipe-link-card";
import { RememberButton, useDishFavorites } from "@/components/dish-favorites";
import { isHttpUrl } from "@/lib/link-preview";
import { AiPlanPanel, dayPrompt } from "@/components/ai-plan";
import { planningNotes } from "@/lib/planning-notes";
import { wantsQuick } from "@/lib/day-notes";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase/client";
import { dishEmoji, guessDishCategory } from "@/lib/dish-categories";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { WEEKDAYS, addDays, fromISO, shortDate, toISO } from "@/lib/dates";
import { RecipeImportButton } from "@/components/recipe-import-button";
import { RecipeSearch } from "@/components/recipe-search";
import {
  importRecipe,
  recipeDraftsWithProducts,
  type ImportedRecipe,
} from "@/lib/recipes";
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
import { setMealsShopped, syncMeal } from "@/lib/week-sync";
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
  /** Dagens kommentar fra ukeplanen, f.eks. «Hockeytrening – rask rett» */
  dayNote?: string;
  /** Dagen har en middag fra før: dette er en rett til (tilbehør, f.eks. kålrotstappe til pinnekjøtt) */
  extra?: boolean;
};

export function MealSheet({
  open,
  date,
  meal,
  onClose,
  onSaved,
  onMove,
  dayNote = "",
  extra = false,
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
          dayNote={dayNote}
          extra={extra}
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
  dayNote,
  extra,
}: {
  date: string;
  meal: MealEntry | null;
  dayNote: string;
  extra: boolean;
  onSaved: () => void;
  onMove?: () => void;
}) {
  const { family, me, members } = useFamily();
  const { ratings } = useRatings();
  const fav = useDishFavorites();
  const [favBusy, setFavBusy] = useState(false);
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
  const [fetchingLink, setFetchingLink] = useState(false);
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

  // Bilde hentet fra en oppskriftslenke (lagres på retten hvis den legges i Retter)
  const [importedMinutes, setImportedMinutes] = useState<number | null>(null);
  const [askAi, setAskAi] = useState(false);
  // 🛒 Legg middagens varer i handlelisten med en gang (ellers via «Legg i handlelisten» på uken)
  const [addToList, setAddToList] = useState(false);
  const [searchImport, setSearchImport] = useState<{
    busy: boolean;
    text: string | null;
    ok: boolean;
  }>({ busy: false, text: null, ok: true });

  /** Oppskrift hentet fra en lenke: navn, porsjoner og ingredienser inn i skjemaet. */
  async function applyImport(r: ImportedRecipe) {
    setTitle(r.name);
    setRecipeUrl(r.url);
    if (r.servings) setServings(r.servings);
    setImportedMinutes(r.minutes);
    const drafts = await recipeDraftsWithProducts(r);
    // Samme oppskrift hentet på nytt: bytt ut varene som ble lagret fra den forrige gang
    const sameRecipe = !!meal?.recipe_url && sameLink(meal.recipe_url, r.url);
    setLines((prev) => [
      ...prev.filter((l) => !l.fromImport && !(sameRecipe && l.ingredientId)),
      ...drafts.map((d) => ({ ...d, fromImport: true })),
    ]);
    if (!meal?.dish_id) {
      setSaveToBank(true);
      setBankKind("recipe");
    }
  }

  /**
   * Lenke limt inn (eller valgt fra «🔎 Finn oppskrift»): hent oppskriften og legg varene i handlelisten ved
   * lagring.
   */
  async function importLink(url: string) {
    setRecipeUrl(url);
    setSearchImport({ busy: true, text: null, ok: true });
    const r = await importRecipe(url);
    if ("error" in r) {
      setSearchImport({ busy: false, text: r.error, ok: false });
      return;
    }
    await applyImport(r);
    setAddToList(true);
    setSearchImport({
      busy: false,
      ok: true,
      text: `Hentet «${r.name}» fra ${r.source}: ${r.ingredients.length} ingredienser. Se over varene og trykk «Legg til».`,
    });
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
      ratings,
      notes: planningNotes(family),
      favorites: new Set(fav.favorites.map((f) => f.id)),
      quick: wantsQuick(dayNote),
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
        ratings,
        notes: planningNotes(family),
      favorites: new Set(fav.favorites.map((f) => f.id)),
        quick: wantsQuick(dayNote),
      });
    }
    setShownIdeas(exclude);
    setIdeas(list);
    setShowSuggestions(false);
  }

  const linkedDish = meal?.dish_id
    ? dishes.find((d) => d.id === meal.dish_id)
    : undefined;

  async function pick(d: Dish) {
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
    // Favoritt fra lenke: ingrediensene hentes fra oppskriftssiden hver gang
    if (d.link_only && d.url) {
      setFetchingLink(true);
      const r = await importRecipe(d.url);
      setFetchingLink(false);
      if ("error" in r) return setError(`Fikk ikke hentet ingrediensene: ${r.error}`);
      if (r.servings && !d.servings) setServings(r.servings);
      const drafts = await recipeDraftsWithProducts(r);
      setLines((prev) => [
        ...prev.filter((l) => l.fromDish === undefined),
        ...drafts.map((x) => ({ ...x, fromDish: d.id })),
      ]);
    }
  }

  function unpick() {
    if (selected)
      setLines((prev) => prev.filter((l) => l.fromDish !== selected.id));
    setSelected(null);
    setRecipeUrl("");
  }

  // Lenken er husket i forslagsbanken (som egen rett) – middagen kobles til den retten
  const rememberedLinkDish = isHttpUrl(recipeUrl)
    ? fav.favorites.find(
        (d) => d.url === recipeUrl.trim() && d.family_id === family.id,
      )
    : undefined;
  const bankDish = selected ?? linkedDish;
  const remembered = bankDish
    ? fav.isFavorite(bankDish.id)
    : fav.isLinkFavorite(recipeUrl);
  const canRemember = !!bankDish || (isHttpUrl(recipeUrl) && !!title.trim());

  async function toggleRemember() {
    setFavBusy(true);
    setError(null);
    const err = bankDish
      ? await fav.toggle(bankDish, !remembered)
      : remembered
        ? await fav.forgetLink(recipeUrl)
        : await fav.rememberLink({
            title: title.trim(),
            url: recipeUrl.trim(),
            category: guessDishCategory(
              title,
              lines.map((l) => l.name),
            ),
          });
    if (err) setError(err);
    setFavBusy(false);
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
      ...(selected
        ? { dish_id: selected.id }
        : !meal?.dish_id && rememberedLinkDish
          ? { dish_id: rememberedLinkDish.id }
          : {}),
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
    // Hentet fra en oppskriftslenke: lagres bare som favoritt (tittel, lenke, kategori) – vi kopierer ikke oppskriften
    const asFavorite = isHttpUrl(recipeUrl) && lines.some((l) => l.fromImport);
    if (saveToBank && !selected && !meal?.dish_id && !rememberedLinkDish) {
      const { data: dish, error } = await supabase
        .from("dishes")
        .insert({
          family_id: family.id,
          name: title.trim(),
          kind: asFavorite ? "recipe" : bankKind,
          link_only: asFavorite,
          url: recipeUrl.trim() || null,
          servings: asFavorite ? null : servings,
          minutes: asFavorite ? null : importedMinutes,
          category: guessDishCategory(
            title,
            lines.map((l) => l.name),
          ),
          created_by: me.id,
        })
        .select("id")
        .single();
      if (error) return fail(error.message);
      const ingredients = (asFavorite ? [] : lines)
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
      // Favoritt fra lenke havner også i forslagsbanken
      if (asFavorite) await fav.toggle(dish.id, true);
    }

    if (addToList && !meal?.shopped_at) {
      const e3 = await syncMeal(family.id, me.id, mealId!, date);
      if (e3) return fail(`Middagen er lagret, men varene kom ikke i handlelisten: ${e3}`);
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

  async function toggleShopped() {
    if (!meal) return;
    setBusy(true);
    const err = await setMealsShopped([meal.id], me.id, !meal.shopped_at);
    if (err) return fail(err);
    setBusy(false);
    onSaved();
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
      {dayNote && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">📝 {dayNote}</p>
      )}
      <div className="relative">
        <label className="label" htmlFor="title">
          {extra ? "Rett til middagen (f.eks. tilbehør)" : "Middag"}
        </label>
        <div className="flex gap-2">
          <input
            id="title"
            className="input min-w-0 flex-1"
            required
            autoFocus={!meal}
            autoComplete="off"
            placeholder={
              extra
                ? "F.eks. Kålrotstappe, eller lim inn en lenke"
                : dishes.length
                  ? "Søk i rettene, skriv en ny eller lim inn en lenke"
                  : "F.eks. Taco, eller lim inn en lenke"
            }
            value={title}
            onPaste={(e) => {
              // Lenke limt inn som navn: hent oppskriften fra siden
              const text = e.clipboardData.getData("text").trim();
              if (!selected && isHttpUrl(text)) {
                e.preventDefault();
                setShowSuggestions(false);
                importLink(text);
              }
            }}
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
            <button
              type="button"
              className="btn-ghost w-full text-sm text-brand-700"
              onClick={() => setAskAi((v) => !v)}
            >
              🤖 Spør AI-en din i stedet
            </button>
            {askAi && <AiPlanPanel prompt={dayPrompt(date, dayNote)} />}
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

      {!meal && !selected && !title.trim() && !ideas && fav.favorites.length > 0 && (
        <div>
          <p className="label">♥ Forslagsbanken</p>
          <ul className="-mx-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1">
            {fav.favorites.map((d) => (
              <li key={d.id} className="w-28 shrink-0 snap-start">
                <button
                  type="button"
                  className="block w-full text-left active:opacity-70"
                  onClick={() => pick(d)}
                >
                  <DishThumb
                    image={d.image_url}
                    url={d.url}
                    className="aspect-square w-full rounded-xl"
                    fallback={
                      <span
                        className="flex aspect-square w-full items-center justify-center rounded-xl bg-rose-50 text-3xl"
                        aria-hidden
                      >
                        {dishEmoji(
                          d.category,
                          d.name,
                          (d.dish_ingredients ?? []).map((i) => i.name),
                        ) ?? (d.kind === "ready_meal" ? "📦" : "🍳")}
                      </span>
                    }
                  />
                  <span className="mt-1 line-clamp-2 block text-sm leading-tight font-medium">
                    {d.name}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {selected && (
        <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold text-brand-700">
              {selected.kind === "ready_meal" ? "📦" : "🍳"}{" "}
              {DISH_KIND_LABEL[selected.kind]} fra{" "}
              {selected.family_id === family.id
                ? "rettebanken"
                : "fellesbanken"}
              {selected.minutes ? ` · ⏱ ${selected.minutes} min` : ""}
            </span>
            <button
              type="button"
              className="text-sm text-stone-500 underline"
              onClick={unpick}
            >
              Fjern
            </button>
          </div>
          {selected.link_only ? (
            <p className="text-xs text-stone-500">
              {fetchingLink
                ? "Henter ingrediensene fra oppskriftssiden …"
                : "🔗 Rett fra lenke – ingrediensene er hentet fra siden og lagt til under."}
            </p>
          ) : (selected.dish_ingredients ?? []).length > 0 ? (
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

      {!selected && !linkedDish && !isHttpUrl(recipeUrl) && !searchImport.busy && (
        <RecipeSearch
          query={title}
          date={date}
          dayNote={dayNote}
          onLink={importLink}
        />
      )}
      {(searchImport.busy || searchImport.text) && (
        <p
          className={`rounded-xl px-3 py-2 text-sm ${
            searchImport.busy
              ? "bg-stone-100 text-stone-600"
              : searchImport.ok
                ? "bg-brand-50 text-brand-800"
                : "bg-red-50 text-red-700"
          }`}
        >
          {searchImport.busy ? "Henter oppskriften …" : searchImport.text}
        </p>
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
            onPaste={(e) => {
              const text = e.clipboardData.getData("text").trim();
              if (!selected && isHttpUrl(text)) {
                e.preventDefault();
                importLink(text);
              }
            }}
          />
          {!selected && (
            <RecipeImportButton
              url={recipeUrl}
              onImported={applyImport}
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
      {isHttpUrl(recipeUrl) ? (
        <RecipeLinkCard url={recipeUrl.trim()} image={(selected ?? linkedDish)?.image_url} />
      ) : (
        (selected ?? linkedDish)?.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={(selected ?? linkedDish)!.image_url!}
            alt=""
            className="aspect-[16/9] w-full rounded-xl bg-stone-100 object-cover"
          />
        )
      )}
      {canRemember && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-stone-500">
            {remembered
              ? "Ligger i forslagsbanken – velg den raskt neste gang."
              : "Husk retten i forslagsbanken, så finner dere den raskt igjen."}
          </p>
          <RememberButton
            on={remembered}
            busy={favBusy}
            onToggle={toggleRemember}
          />
        </div>
      )}
      {(meal || selected) && (
        <div>
          <span className="label">Stjerner</span>
          {(selected?.id ?? meal?.dish_id) || isHttpUrl(recipeUrl) ? (
            <StarRating k={{ dishId: selected?.id ?? meal?.dish_id, url: recipeUrl.trim() || null }} />
          ) : (
            <p className="text-sm text-stone-500">
              Legg inn en lenke til oppskriften eller lagre retten i Retter for å gi stjerner.
            </p>
          )}
        </div>
      )}
      <div>
        <label className="label" htmlFor="notes">
          Notat
        </label>
        <textarea
          id="notes"
          className="input min-h-24 resize-y"
          rows={3}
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
        {lines.some((l) => l.name.trim()) && !meal?.shopped_at ? (
          <label className="mt-3 flex items-start gap-3 rounded-xl border border-stone-200 p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600"
              checked={addToList}
              onChange={(e) => setAddToList(e.target.checked)}
            />
            <span>
              <span className="block font-medium">
                🛒 Legg varene i handlelisten nå
              </span>
              <span className="block text-xs text-stone-500">
                Bare denne middagen. Varer merket «Har» kommer ikke som noe å
                kjøpe.
              </span>
            </span>
          </label>
        ) : (
          <p className="mt-1 text-xs text-stone-400">
            Varene legges i handlelisten når du trykker «Legg i handlelisten» på
            uken.
          </p>
        )}
      </div>

      {!selected && !meal?.dish_id && !rememberedLinkDish && (
        <div className="rounded-xl border border-stone-200 p-3">
          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="h-5 w-5 accent-brand-600"
              checked={saveToBank}
              onChange={(e) => setSaveToBank(e.target.checked)}
            />
            {isHttpUrl(recipeUrl) && lines.some((l) => l.fromImport)
              ? "♥ Husk i forslagsbanken"
              : "Lagre i rettebanken"}
          </label>
          {saveToBank && isHttpUrl(recipeUrl) && lines.some((l) => l.fromImport) && (
            <p className="mt-2 text-xs text-stone-500">
              Vi lagrer bare navnet og lenken (og stjernene deres). Ingrediensene hentes fra siden hver gang
              dere bruker retten.
            </p>
          )}
          {saveToBank && !(isHttpUrl(recipeUrl) && lines.some((l) => l.fromImport)) && (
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

      {meal && (
        <button
          type="button"
          className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium ${
            meal.shopped_at
              ? "bg-sky-50 text-sky-800 active:bg-sky-100"
              : "border border-stone-200 text-stone-700 active:bg-stone-50"
          }`}
          onClick={toggleShopped}
          disabled={busy}
        >
          {meal.shopped_at
            ? "✓ Handlet · angre"
            : "🛒 Merk som handlet (tas ut av handlelisten)"}
        </button>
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

function sameLink(a: string, b: string) {
  const norm = (u: string) => u.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/^https?:\/\/(www\.)?/i, "").toLowerCase();
  return norm(a) === norm(b);
}
