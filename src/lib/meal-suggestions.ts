import { getSupabase } from "@/lib/supabase/client";
import { isStaple, loadStaples } from "@/lib/staples";
import type { MealSuggestion } from "@/lib/types";

/** Velg et AI-forslag: det blir middagen på dagen (med ingrediensene), og forslagene for dagen fjernes. */
export async function chooseSuggestion(s: MealSuggestion, memberId: string): Promise<string | null> {
  const supabase = getSupabase();
  const { data: meal, error } = await supabase
    .from("meal_entries")
    .insert({
      family_id: s.family_id,
      date: s.date,
      meal_type: "dinner",
      title: s.title,
      recipe_url: s.recipe_url,
      servings: s.servings,
      notes: s.reason,
      source: "ai",
      dish_id: s.dish_id,
      created_by: memberId,
    })
    .select("id")
    .single();
  if (error) return error.message;

  if (s.ingredients.length) {
    const staples = await loadStaples(s.family_id);
    const { error: e2 } = await supabase.from("meal_ingredients").insert(
      s.ingredients.map((i, position) => ({
        family_id: s.family_id,
        meal_entry_id: meal.id,
        name: i.name,
        quantity: i.quantity,
        pantry: isStaple(staples, i),
        position,
      })),
    );
    if (e2) return e2.message;
  }
  return clearSuggestions(s.family_id, s.date);
}

export async function clearSuggestions(familyId: string, date: string): Promise<string | null> {
  const { error } = await getSupabase()
    .from("meal_suggestions")
    .delete()
    .eq("family_id", familyId)
    .eq("date", date);
  return error?.message ?? null;
}
