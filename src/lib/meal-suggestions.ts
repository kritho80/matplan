import { getSupabase } from "@/lib/supabase/client";
import { isStaple, loadStaples } from "@/lib/staples";
import { importRecipe, recipeDraftsWithProducts } from "@/lib/recipes";
import type { MealSuggestion } from "@/lib/types";

/** Det som trengs for å gjøre et forslag om til en middag. */
export type ChosenSuggestion = Pick<
  MealSuggestion,
  "family_id" | "date" | "title" | "recipe_url" | "reason" | "dish_id"
>;

type Line = { name: string; quantity: string | null; pantry?: boolean; product_id?: string | null };

/**
 * Velg et AI-forslag: det blir middagen på dagen, og forslagene for dagen fjernes.
 * Ingrediensene hentes først nå – fra rettebanken eller fra oppskriftslenken.
 * Svarer med en feilmelding, eller { note } hvis middagen ble lagt inn uten ingredienser.
 */
export async function chooseSuggestion(
  s: ChosenSuggestion,
  memberId: string,
  source: "ai" | "manual" = "ai",
): Promise<{ error: string } | { note: string | null; mealId: string }> {
  const supabase = getSupabase();
  let lines: Line[] = [];
  let servings: number | null = null;
  let note: string | null = null;

  if (s.dish_id) {
    const { data: dish } = await supabase
      .from("dishes")
      .select("servings, link_only, dish_ingredients(name,quantity,pantry,product_id,position)")
      .eq("id", s.dish_id)
      .maybeSingle();
    if (dish) {
      servings = dish.servings;
      lines = ((dish.dish_ingredients as (Line & { position: number })[]) ?? []).sort(
        (a, b) => a.position - b.position,
      );
    }
  }
  // Favoritt fra lenke (eller forslag fra nettet): ingrediensene hentes fra siden nå
  if (!lines.length && s.recipe_url) {
    const r = await importRecipe(s.recipe_url);
    if ("error" in r) note = `Fikk ikke hentet ingrediensene (${r.error}) – legg dem inn selv på middagen.`;
    else {
      servings = r.servings;
      lines = await recipeDraftsWithProducts(r);
    }
  }

  const { data: meal, error } = await supabase
    .from("meal_entries")
    .insert({
      family_id: s.family_id,
      date: s.date,
      meal_type: "dinner",
      title: s.title,
      recipe_url: s.recipe_url,
      servings,
      notes: s.reason,
      source,
      dish_id: s.dish_id,
      created_by: memberId,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  if (lines.length) {
    const staples = await loadStaples(s.family_id);
    const { error: e2 } = await supabase.from("meal_ingredients").insert(
      lines.map((i, position) => ({
        family_id: s.family_id,
        meal_entry_id: meal.id,
        name: i.name,
        quantity: i.quantity,
        product_id: i.product_id ?? null,
        pantry: i.pantry || isStaple(staples, i),
        position,
      })),
    );
    if (e2) return { error: e2.message };
  }
  const err = await clearSuggestions(s.family_id, s.date);
  return err ? { error: err } : { note, mealId: meal.id };
}

export async function clearSuggestions(familyId: string, date: string): Promise<string | null> {
  const { error } = await getSupabase()
    .from("meal_suggestions")
    .delete()
    .eq("family_id", familyId)
    .eq("date", date);
  return error?.message ?? null;
}
