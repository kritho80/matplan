import { getSupabase } from "@/lib/supabase/client";
import { isStaple, loadStaples } from "@/lib/staples";
import { importRecipe, recipeDrafts } from "@/lib/recipes";
import type { MealSuggestion } from "@/lib/types";

type Line = { name: string; quantity: string | null; pantry?: boolean; product_id?: string | null };

/**
 * Velg et AI-forslag: det blir middagen på dagen, og forslagene for dagen fjernes.
 * Ingrediensene hentes først nå – fra rettebanken eller fra oppskriftslenken.
 * Svarer med en feilmelding, eller { note } hvis middagen ble lagt inn uten ingredienser.
 */
export async function chooseSuggestion(
  s: MealSuggestion,
  memberId: string,
): Promise<{ error: string } | { note: string | null }> {
  const supabase = getSupabase();
  let lines: Line[] = [];
  let servings: number | null = null;
  let note: string | null = null;

  if (s.dish_id) {
    const { data: dish } = await supabase
      .from("dishes")
      .select("servings, dish_ingredients(name,quantity,pantry,product_id,position)")
      .eq("id", s.dish_id)
      .maybeSingle();
    if (dish) {
      servings = dish.servings;
      lines = ((dish.dish_ingredients as (Line & { position: number })[]) ?? []).sort(
        (a, b) => a.position - b.position,
      );
    }
  } else if (s.recipe_url) {
    const r = await importRecipe(s.recipe_url);
    if ("error" in r) note = `Fikk ikke hentet ingrediensene (${r.error}) – legg dem inn selv på middagen.`;
    else {
      servings = r.servings;
      lines = recipeDrafts(r);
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
      source: "ai",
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
  return err ? { error: err } : { note };
}

export async function clearSuggestions(familyId: string, date: string): Promise<string | null> {
  const { error } = await getSupabase()
    .from("meal_suggestions")
    .delete()
    .eq("family_id", familyId)
    .eq("date", date);
  return error?.message ?? null;
}

export type LinkPreview = {
  title: string | null;
  image: string | null;
  source: string;
  minutes: number | null;
  servings: number | null;
};

const previews = new Map<string, Promise<LinkPreview | null>>();

/** Forhåndsvisning av en lenke, hentet fra siden ved visning (lagres ikke, bare i minnet i økten). */
export function loadPreview(url: string): Promise<LinkPreview | null> {
  let p = previews.get(url);
  if (!p) {
    p = fetch(`/api/recipes/preview?url=${encodeURIComponent(url)}`)
      .then((r) => (r.ok ? (r.json() as Promise<LinkPreview>) : null))
      .catch(() => null);
    previews.set(url, p);
  }
  return p;
}
