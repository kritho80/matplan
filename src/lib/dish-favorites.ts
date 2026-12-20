import { getSupabase } from "@/lib/supabase/client";
import { guessDishCategory } from "@/lib/dish-categories";
import { DISH_SELECT, sortIngredients } from "@/lib/dishes";
import type { Dish } from "@/lib/types";

/**
 * Forslagsbanken: retter og lenker familien har valgt å huske (♥).
 * Peker på egne retter eller retter i fellesbanken. En lenke som ikke er en rett fra før,
 * lagres som rett med link_only (bare navn, lenke og kategori – ingrediensene hentes fra siden).
 */
export async function loadDishFavorites(familyId: string): Promise<Dish[]> {
  const { data } = await getSupabase()
    .from("family_dish_favorites")
    .select(`created_at, dish:dishes(${DISH_SELECT})`)
    .eq("family_id", familyId)
    .order("created_at", { ascending: false });
  return ((data as unknown as { dish: Dish | null }[]) ?? [])
    .map((r) => r.dish)
    .filter((d): d is Dish => !!d)
    .map(sortIngredients);
}

export async function setDishFavorite(familyId: string, memberId: string, dishId: string, on: boolean) {
  const db = getSupabase().from("family_dish_favorites");
  const { error } = on
    ? await db.upsert(
        { family_id: familyId, dish_id: dishId, created_by: memberId },
        { onConflict: "family_id,dish_id", ignoreDuplicates: true },
      )
    : await db.delete().eq("family_id", familyId).eq("dish_id", dishId);
  return error?.message ?? null;
}

/** Finn familiens rett med samme lenke, eller lag en «fra lenke»-rett (uten ingredienser). */
export async function dishForLink(
  familyId: string,
  memberId: string,
  link: { title: string; url: string; category?: string | null },
): Promise<{ id: string } | { error: string }> {
  const supabase = getSupabase();
  const url = link.url.trim();
  const { data: existing } = await supabase
    .from("dishes")
    .select("id")
    .eq("family_id", familyId)
    .eq("url", url)
    .limit(1)
    .maybeSingle();
  if (existing) return { id: existing.id as string };
  const { data, error } = await supabase
    .from("dishes")
    .insert({
      family_id: familyId,
      name: link.title.trim(),
      kind: "recipe",
      link_only: true,
      url,
      category: link.category ?? guessDishCategory(link.title, []),
      created_by: memberId,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  return { id: data.id as string };
}
