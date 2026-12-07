import { getSupabase } from "@/lib/supabase/client";
import type { Product } from "@/lib/types";

/** Familiens favorittvarer, sortert på navn. */
export async function loadFavorites(familyId: string): Promise<Product[]> {
  const { data } = await getSupabase()
    .from("family_favorites")
    .select("product:products(*)")
    .eq("family_id", familyId);
  return ((data as unknown as { product: Product | null }[]) ?? [])
    .map((r) => r.product)
    .filter((p): p is Product => !!p)
    .sort((a, b) => (a.brand ?? a.name).localeCompare(b.brand ?? b.name, "nb") || a.name.localeCompare(b.name, "nb"));
}

export async function setFavorite(familyId: string, memberId: string, productId: string, on: boolean) {
  const db = getSupabase().from("family_favorites");
  const { error } = on
    ? await db.upsert({ family_id: familyId, product_id: productId, created_by: memberId }, { onConflict: "family_id,product_id", ignoreDuplicates: true })
    : await db.delete().eq("family_id", familyId).eq("product_id", productId);
  return error?.message ?? null;
}
