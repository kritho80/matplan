import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import { productLabel } from "@/lib/products";
import { loadRegistry, registryCategory } from "@/lib/registry";
import type {
  ItemStatus,
  MealEntry,
  MealIngredient,
  Product,
  ShoppingItem,
} from "@/lib/types";

/** Familiens faste merkevare per generell vare (generic_id → produkt). */
export type ProductPrefs = Record<string, Product>;

/** Varen ingrediensen blir i handlelisten: familiens merkevare hvis den er valgt, ellers ingrediensen. */
export function shoppingProduct(
  ing: Pick<MealIngredient, "name" | "product_id">,
  prefs: ProductPrefs = {},
) {
  const pref = ing.product_id ? prefs[ing.product_id] : undefined;
  return pref
    ? { name: productLabel(pref), product_id: pref.id, product: pref }
    : { name: ing.name, product_id: ing.product_id ?? null, product: null };
}

/**
 * En ukes meny mot handlelisten.
 * Ingrediensene ligger på middagene (meal_ingredients). «Legg i handlelisten» lager varer med
 * meal_ingredient_id, og her ser vi hva som mangler, er endret eller er fjernet fra menyen.
 */

export type WeekMeal = Pick<MealEntry, "id" | "date" | "title"> & {
  /** Merket «handlet»: ingrediensene skal ikke i handlelisten */
  shopped_at?: string | null;
  dish?: { category: string | null } | null;
};

export type WeekState =
  /** Ingen middager med varer */
  | "empty"
  /** Ingenting fra uken er lagt i handlelisten */
  | "not_added"
  /** Alt ligger i handlelisten */
  | "in_list"
  /** Noe mangler, er endret eller er fjernet fra menyen */
  | "out_of_sync"
  /** Merket som bestilt (og ingenting er endret siden) */
  | "ordered"
  /** Alt er lagt inn og krysset av som handlet / har, eller middagene er merket handlet */
  | "done";

export type WeekDiff = {
  missing: {
    ing: MealIngredient;
    meal?: WeekMeal;
    /** Navn og produkt varen får i handlelisten (familiens merkevare hvis valgt) */
    name: string;
    product_id: string | null;
  }[];
  changed: {
    ing: MealIngredient;
    item: ShoppingItem;
    meal?: WeekMeal;
    patch: Partial<ShoppingItem>;
  }[];
  /** Varer fra menyen som ikke lenger finnes på middagen */
  removed: { item: ShoppingItem; meal?: WeekMeal }[];
};

export type WeekSync = WeekDiff & {
  state: WeekState;
  ingredientCount: number;
  linkedCount: number;
  orderedAt: string | null;
  /** Middager som ikke er merket handlet */
  openMealIds: string[];
  /** Middager som er merket handlet */
  shoppedMealIds: string[];
};

function statusFor(ing: MealIngredient, item: ShoppingItem): ItemStatus {
  if (ing.pantry) return item.status === "bought" ? "bought" : "have";
  return item.status === "have" ? "needed" : item.status;
}

export function computeWeek(
  meals: WeekMeal[],
  ingredients: MealIngredient[],
  items: ShoppingItem[],
  orderedAt: string | null = null,
  prefs: ProductPrefs = {},
): WeekSync {
  const mealById = new Map(meals.map((m) => [m.id, m]));
  const mealIds = new Set(meals.map((m) => m.id));
  // Middager merket «handlet» er ferdige: ingrediensene skal ikke i listen
  const shoppedIds = new Set(meals.filter((m) => m.shopped_at).map((m) => m.id));
  const ings = ingredients.filter(
    (i) => mealIds.has(i.meal_entry_id) && !shoppedIds.has(i.meal_entry_id),
  );
  const shoppedIngCount = ingredients.filter((i) =>
    shoppedIds.has(i.meal_entry_id),
  ).length;
  const ingIds = new Set(ings.map((i) => i.id));
  const weekItems = items.filter(
    (i) =>
      (i.meal_entry_id && mealIds.has(i.meal_entry_id)) ||
      (i.meal_ingredient_id && ingIds.has(i.meal_ingredient_id)),
  );
  const byIng = new Map<string, ShoppingItem>();
  for (const it of weekItems)
    if (it.meal_ingredient_id && ingIds.has(it.meal_ingredient_id))
      byIng.set(it.meal_ingredient_id, it);

  const diff: WeekDiff = { missing: [], changed: [], removed: [] };
  for (const ing of ings) {
    const meal = mealById.get(ing.meal_entry_id);
    const item = byIng.get(ing.id);
    const want = shoppingProduct(ing, prefs);
    if (!item) {
      diff.missing.push({ ing, meal, name: want.name, product_id: want.product_id });
      continue;
    }
    const patch: Partial<ShoppingItem> = {};
    // Byttet til en merkevare av samme generelle vare i handlelisten: la den stå
    const swapped =
      !!ing.product_id &&
      item.product_id !== want.product_id &&
      item.product?.generic_id === ing.product_id;
    if (!swapped) {
      if (item.name !== want.name) patch.name = want.name;
      if ((item.product_id ?? null) !== want.product_id)
        patch.product_id = want.product_id;
    }
    if ((item.quantity ?? null) !== (ing.quantity ?? null))
      patch.quantity = ing.quantity ?? null;
    if (item.meal_entry_id !== ing.meal_entry_id)
      patch.meal_entry_id = ing.meal_entry_id;
    const status = statusFor(ing, item);
    if (status !== item.status) patch.status = status;
    if (Object.keys(patch).length)
      diff.changed.push({ ing, item, meal, patch });
  }
  for (const it of weekItems) {
    if (it.meal_ingredient_id && ingIds.has(it.meal_ingredient_id)) continue;
    // Varer som er handlet får stå, de er allerede kjøpt
    if (it.status === "bought") continue;
    diff.removed.push({
      item: it,
      meal: it.meal_entry_id ? mealById.get(it.meal_entry_id) : undefined,
    });
  }

  const linked = byIng.size;
  let state: WeekState;
  if (!ings.length && !diff.removed.length)
    state = shoppedIngCount ? "done" : "empty";
  else if (!linked && !diff.removed.length) state = "not_added";
  else if (diff.missing.length || diff.changed.length || diff.removed.length)
    state = "out_of_sync";
  else if (orderedAt) state = "ordered";
  else if ([...byIng.values()].every((i) => i.status !== "needed"))
    state = "done";
  else state = "in_list";
  return {
    ...diff,
    state,
    ingredientCount: ings.length,
    linkedCount: linked,
    orderedAt,
    openMealIds: meals.filter((m) => !shoppedIds.has(m.id)).map((m) => m.id),
    shoppedMealIds: [...shoppedIds],
  };
}

/** Henter middager, ingredienser og handlelistevarer for perioden. */
export async function loadWeekData(
  familyId: string,
  from: string,
  to: string,
  supabase: SupabaseClient = getSupabase(),
) {
  const { data: mealsData } = await supabase
    .from("meal_entries")
    .select("id,date,title,shopped_at,dish:dishes(category)")
    .eq("family_id", familyId)
    .eq("meal_type", "dinner")
    .gte("date", from)
    .lte("date", to);
  const meals = (mealsData as unknown as WeekMeal[]) ?? [];
  const { data: statusData } = await supabase
    .from("week_status")
    .select("week_start,ordered_at")
    .eq("family_id", familyId)
    .gte("week_start", from)
    .lte("week_start", to);
  const ordered: Record<string, string> = {};
  for (const r of (statusData as {
    week_start: string;
    ordered_at: string | null;
  }[]) ?? [])
    if (r.ordered_at) ordered[r.week_start] = r.ordered_at;
  const prefs = await loadProductPrefs(familyId, supabase);
  if (!meals.length)
    return {
      meals,
      ingredients: [] as MealIngredient[],
      items: [] as ShoppingItem[],
      ordered,
      prefs,
    };
  const ids = meals.map((m) => m.id);
  const [{ data: ings }, { data: items }] = await Promise.all([
    supabase
      .from("meal_ingredients")
      .select("*, product:products(*)")
      .in("meal_entry_id", ids)
      .order("position"),
    supabase
      .from("shopping_items")
      .select("*, product:products(*)")
      .in("meal_entry_id", ids),
  ]);
  return {
    meals,
    ingredients: (ings as MealIngredient[]) ?? [],
    items: (items as unknown as ShoppingItem[]) ?? [],
    ordered,
    prefs,
  };
}

/** Familiens valgte merkevarer, slått opp på den generelle varen. */
export async function loadProductPrefs(
  familyId: string,
  supabase: SupabaseClient = getSupabase(),
): Promise<ProductPrefs> {
  const { data } = await supabase
    .from("family_product_prefs")
    .select("generic_id, product:products!family_product_prefs_product_id_fkey(*)")
    .eq("family_id", familyId);
  const prefs: ProductPrefs = {};
  for (const r of (data as unknown as { generic_id: string; product: Product | null }[]) ?? [])
    if (r.product) prefs[r.generic_id] = r.product;
  return prefs;
}

/** Slår opp butikkategorien ut fra produktet varen er koblet til, ellers navnet i vareregisteret. */
async function loadCategories(
  productIds: (string | null | undefined)[],
  supabase: SupabaseClient,
  needed: boolean,
) {
  const ids = [...new Set(productIds.filter((x): x is string => !!x))];
  const [registry, { data }] = await Promise.all([
    needed ? loadRegistry(supabase) : null,
    ids.length
      ? supabase.from("products").select("id,name,category").in("id", ids)
      : Promise.resolve({ data: [] }),
  ]);
  const byId = new Map(
    ((data as Pick<Product, "id" | "name" | "category">[]) ?? []).map((p) => [p.id, p]),
  );
  return (name: string, productId: string | null | undefined) =>
    registry ? registryCategory(name, productId ? byId.get(productId) : null, registry) : "annet";
}

/** Legger uken i handlelisten: nye varer inn, endrede oppdateres, fjernede tas ut. */
export async function syncWeek(
  familyId: string,
  memberId: string,
  diff: WeekDiff,
  supabase: SupabaseClient = getSupabase(),
) {
  // Kategorien følger varen i registeret, også når varen på linjen er byttet
  const relabeled = diff.changed.filter((c) => c.patch.name !== undefined || c.patch.product_id !== undefined);
  const categoryFor = await loadCategories(
    [
      ...diff.missing.map((m) => m.product_id),
      ...relabeled.map((c) => (c.patch.product_id !== undefined ? c.patch.product_id : c.item.product_id)),
    ],
    supabase,
    diff.missing.length + relabeled.length > 0,
  );
  if (diff.missing.length) {
    // Uten familiens faste merke står den generelle varen (Thomas 2026-12-20). Merke velges med «Bytt».
    const { error } = await supabase.from("shopping_items").insert(
      diff.missing.map(({ ing, name, product_id }) => ({
        family_id: familyId,
        meal_entry_id: ing.meal_entry_id,
        meal_ingredient_id: ing.id,
        name,
        quantity: ing.quantity,
        product_id,
        category: categoryFor(ing.name, product_id),
        status: (ing.pantry ? "have" : "needed") as ItemStatus,
        added_by: memberId,
      })),
    );
    if (error) return error.message;
  }
  for (const c of diff.changed) {
    const patch: Record<string, unknown> = { ...c.patch };
    if (relabeled.includes(c))
      patch.category = categoryFor(
        c.ing.name,
        c.patch.product_id !== undefined ? c.patch.product_id : c.item.product_id,
      );
    if (c.patch.status) {
      patch.checked_by = c.patch.status === "needed" ? null : memberId;
      patch.checked_at =
        c.patch.status === "needed" ? null : new Date().toISOString();
    }
    const { error } = await supabase
      .from("shopping_items")
      .update(patch)
      .eq("id", c.item.id);
    if (error) return error.message;
  }
  if (diff.removed.length) {
    const { error } = await supabase
      .from("shopping_items")
      .delete()
      .in(
        "id",
        diff.removed.map((r) => r.item.id),
      );
    if (error) return error.message;
  }
  return null;
}

/**
 * Legger én middag i handlelisten (bare varene til den middagen, resten av uken røres ikke).
 * Svarer med en feilmelding, eller null.
 */
export async function syncMeal(
  familyId: string,
  memberId: string,
  mealId: string,
  date: string,
  supabase: SupabaseClient = getSupabase(),
) {
  const data = await loadWeekData(familyId, date, date, supabase);
  const meals = data.meals.filter((m) => m.id === mealId);
  const ids = new Set(meals.map((m) => m.id));
  const sync = computeWeek(
    meals,
    data.ingredients.filter((i) => ids.has(i.meal_entry_id)),
    data.items.filter((i) => i.meal_entry_id && ids.has(i.meal_entry_id)),
    null,
    data.prefs,
  );
  return syncWeek(familyId, memberId, sync, supabase);
}

/**
 * Merk middager som handlet (eller angre).
 * Handlet: varene middagene har i handlelisten fjernes, og ingrediensene legges ikke inn igjen.
 * Angre: middagene blir vanlige igjen og kan legges i handlelisten på nytt.
 */
export async function setMealsShopped(
  mealIds: string[],
  memberId: string,
  shopped: boolean,
  supabase: SupabaseClient = getSupabase(),
) {
  if (!mealIds.length) return null;
  const { error } = await supabase
    .from("meal_entries")
    .update({
      shopped_at: shopped ? new Date().toISOString() : null,
      shopped_by: shopped ? memberId : null,
    })
    .in("id", mealIds);
  if (error) return error.message;
  if (shopped) {
    const { error: delError } = await supabase
      .from("shopping_items")
      .delete()
      .in("meal_entry_id", mealIds);
    if (delError) return delError.message;
  }
  return null;
}

/** Merk uken som bestilt (eller angre). */
export async function setWeekOrdered(
  familyId: string,
  weekStart: string,
  memberId: string,
  ordered: boolean,
  supabase: SupabaseClient = getSupabase(),
) {
  const { error } = await supabase
    .from("week_status")
    .upsert(
      {
        family_id: familyId,
        week_start: weekStart,
        ordered_at: ordered ? new Date().toISOString() : null,
        ordered_by: ordered ? memberId : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "family_id,week_start" },
    );
  return error?.message ?? null;
}

export const WEEK_STATE_LABEL: Record<
  WeekState,
  { label: string; dot: string; chip: string }
> = {
  empty: {
    label: "Ingen varer på menyen",
    dot: "bg-stone-300",
    chip: "bg-stone-100 text-stone-500",
  },
  not_added: {
    label: "Ikke i handlelisten",
    dot: "bg-stone-400",
    chip: "bg-stone-100 text-stone-600",
  },
  in_list: {
    label: "I handlelisten",
    dot: "bg-brand-600",
    chip: "bg-brand-100 text-brand-800",
  },
  out_of_sync: {
    label: "Ute av synk",
    dot: "bg-amber-500",
    chip: "bg-amber-100 text-amber-800",
  },
  ordered: {
    label: "Bestilt",
    dot: "bg-indigo-500",
    chip: "bg-indigo-100 text-indigo-800",
  },
  done: {
    label: "Handlet",
    dot: "bg-sky-500",
    chip: "bg-sky-100 text-sky-800",
  },
};
