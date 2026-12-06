import { getSupabase } from "@/lib/supabase/client";
import type { Dish, DishIngredient } from "@/lib/types";

export const DISH_SELECT = "*, dish_ingredients(*)";

export async function loadDishes(familyId: string): Promise<Dish[]> {
  const { data } = await getSupabase()
    .from("dishes")
    .select(DISH_SELECT)
    .eq("family_id", familyId)
    .order("times_used", { ascending: false })
    .order("name");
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

export type IngredientDraft = Pick<DishIngredient, "name" | "quantity" | "pantry"> & { include?: boolean };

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
      status: i.pantry ? "have" : "needed",
      added_by: memberId,
    }));
  if (!rows.length) return null;
  const { error } = await getSupabase().from("shopping_items").insert(rows);
  return error;
}
