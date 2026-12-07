import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase/client";
import type { DishRating } from "@/lib/types";

/** En rett identifiseres av retten i banken, eller av lenken når middagen ikke ligger i banken. */
export type RatingKey = { dishId?: string | null; url?: string | null };

export type RatingSummary = { avg: number | null; count: number; mine: number | null; byMember: Record<string, number> };

export async function loadRatings(familyId: string, db: SupabaseClient = getSupabase()): Promise<DishRating[]> {
  const { data } = await db.from("dish_ratings").select("*").eq("family_id", familyId);
  return (data as DishRating[]) ?? [];
}

/** Snitt for retten. En rett i banken teller også stjerner gitt på lenken dens (før den ble lagt i banken). */
export function summarize(ratings: DishRating[], key: RatingKey, memberId?: string): RatingSummary {
  const url = key.url?.trim() || null;
  const byMember: Record<string, number> = {};
  for (const r of ratings) {
    const hit = (key.dishId && r.dish_id === key.dishId) || (url && !r.dish_id && r.recipe_url === url);
    if (!hit) continue;
    // Stjerne på retten vinner over stjerne på lenken
    if (r.dish_id || byMember[r.member_id] === undefined) byMember[r.member_id] = r.rating;
  }
  const values = Object.values(byMember);
  return {
    avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
    count: values.length,
    mine: memberId ? (byMember[memberId] ?? null) : null,
    byMember,
  };
}

export function formatAvg(avg: number) {
  return avg.toLocaleString("nb-NO", { maximumFractionDigits: 1, minimumFractionDigits: avg % 1 ? 1 : 0 });
}

/** Sett (eller fjern med null) et medlems stjerner på en rett. */
export async function setRating(
  familyId: string,
  memberId: string,
  key: RatingKey,
  rating: number | null,
  db: SupabaseClient = getSupabase(),
): Promise<string | null> {
  const dishId = key.dishId ?? null;
  const url = dishId ? null : key.url?.trim() || null;
  if (!dishId && !url) return "Retten mangler lenke – lagre den i Retter for å gi stjerner.";
  let q = db.from("dish_ratings").select("id").eq("member_id", memberId);
  q = dishId ? q.eq("dish_id", dishId) : q.is("dish_id", null).eq("recipe_url", url);
  const { data } = await q.maybeSingle();
  const existing = data as { id: string } | null;
  if (rating === null) {
    if (!existing) return null;
    const { error } = await db.from("dish_ratings").delete().eq("id", existing.id);
    return error?.message ?? null;
  }
  const { error } = existing
    ? await db
        .from("dish_ratings")
        .update({ rating, updated_at: new Date().toISOString() })
        .eq("id", existing.id)
    : await db
        .from("dish_ratings")
        .insert({ family_id: familyId, member_id: memberId, dish_id: dishId, recipe_url: url, rating });
  return error?.message ?? null;
}
