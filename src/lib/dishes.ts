import { getSupabase } from "@/lib/supabase/client";
import { itemCategory } from "@/lib/products";
import type { Dish, DishIngredient, ItemStatus, Product, ShoppingItem } from "@/lib/types";

export const DISH_SELECT = "*, dish_ingredients(*, product:products(*))";

/** Familiens egne retter (private og delte). */
export async function loadDishes(familyId: string): Promise<Dish[]> {
  const { data } = await getSupabase()
    .from("dishes")
    .select(DISH_SELECT)
    .eq("family_id", familyId)
    .order("times_used", { ascending: false })
    .order("name");
  return ((data as Dish[]) ?? []).map(sortIngredients);
}

/** Retter andre familier har delt i fellesbanken. */
export async function loadSharedDishes(familyId: string): Promise<Dish[]> {
  const { data } = await getSupabase()
    .from("dishes")
    .select(DISH_SELECT)
    .eq("visibility", "global")
    .neq("family_id", familyId)
    .order("times_used", { ascending: false })
    .order("name")
    .limit(500);
  return ((data as Dish[]) ?? []).map(sortIngredients);
}

export function sortIngredients(d: Dish): Dish {
  return { ...d, dish_ingredients: [...(d.dish_ingredients ?? [])].sort((a, b) => a.position - b.position) };
}

/** Enkel søk: alle ord må finnes i navnet (uavhengig av store/små bokstaver). */
export function matchDish(d: Dish, q: string) {
  const name = d.name.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => name.includes(w));
}

/** Kopierer en delt rett til familiens egen bank (privat), med ingredienser. */
export async function copyDishToFamily(dish: Dish, familyId: string, memberId: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("dishes")
    .insert({
      family_id: familyId,
      name: dish.name,
      kind: dish.kind,
      url: dish.url,
      servings: dish.servings,
      notes: dish.notes,
      tags: dish.tags,
      image_url: dish.image_url,
      category: dish.category,
      copied_from: dish.id,
      created_by: memberId,
    })
    .select("id")
    .single();
  if (error) return { error };
  const rows = (dish.dish_ingredients ?? []).map((i, position) => ({
    dish_id: data.id,
    family_id: familyId,
    name: i.name,
    quantity: i.quantity,
    pantry: i.pantry,
    oda_product_id: i.oda_product_id,
    product_id: i.product_id,
    position,
  }));
  if (rows.length) {
    const { error: e2 } = await supabase.from("dish_ingredients").insert(rows);
    if (e2) return { error: e2 };
  }
  return { id: data.id as string };
}

let appAdminCache: Promise<boolean> | null = null;
/** Er innlogget bruker app-administrator (kan moderere fellesbanken)? */
export function isAppAdmin(): Promise<boolean> {
  if (!appAdminCache) {
    appAdminCache = Promise.resolve(getSupabase().rpc("is_app_admin")).then(({ data }: { data: boolean | null }) => !!data);
  }
  return appAdminCache;
}

export type IngredientDraft = Pick<DishIngredient, "name" | "quantity" | "pantry"> & {
  include?: boolean;
  product_id?: string | null;
  product?: Product | null;
  /** Satt når linjen allerede ligger på handlelisten (middag i menyen). */
  itemId?: string;
  status?: ItemStatus;
  /** Linjen kom fra valgt rett (fjernes hvis retten velges bort). */
  fromDish?: string;
  /** Allerede sjekket mot basisvarene (så «Har» ikke settes på nytt etter at du har endret den). */
  stapleChecked?: boolean;
  /** Stabil nøkkel i skjemaet, så en ny linje kan knyttes til varen som ble laget. */
  key?: string;
};

/** En vare på handlelisten som ingredienslinje. «Har» = status have. */
export function itemToDraft(i: ShoppingItem): IngredientDraft {
  return {
    itemId: i.id,
    status: i.status,
    name: i.name,
    quantity: i.quantity,
    pantry: i.status === "have",
    product_id: i.product_id,
    product: i.product ?? null,
  };
}

export function toDraft(i: DishIngredient): IngredientDraft {
  return { name: i.name, quantity: i.quantity, pantry: i.pantry, product_id: i.product_id, product: i.product ?? null };
}

/** Legger rettens ingredienser i handlelisten, knyttet til middagen. Basisvarer legges inn som «har». */
export async function addIngredientsToList(
  familyId: string,
  memberId: string,
  mealId: string,
  ingredients: IngredientDraft[],
) {
  const rows = ingredients
    .filter((i) => i.include !== false && i.name.trim())
    .map((i) => ({
      family_id: familyId,
      meal_entry_id: mealId,
      name: i.name.trim(),
      quantity: i.quantity?.trim() || null,
      product_id: i.product_id ?? null,
      category: itemCategory(i.name, i.product),
      status: i.pantry ? "have" : "needed",
      added_by: memberId,
    }));
  if (!rows.length) return null;
  const { error } = await getSupabase().from("shopping_items").insert(rows);
  return error;
}
