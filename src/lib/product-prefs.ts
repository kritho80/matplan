import { getSupabase } from "@/lib/supabase/client";
import { loadVariants, productLabel } from "@/lib/products";
import type { Product } from "@/lib/types";

/** Den generelle varen et produkt hører til: seg selv hvis generell, ellers generic_id. */
export function genericIdOf(p: Pick<Product, "id" | "kind" | "generic_id"> | null | undefined) {
  if (!p) return null;
  return p.kind === "generic" ? p.id : (p.generic_id ?? null);
}

/**
 * Lagrer (eller fjerner, hvis den generelle varen velges) familiens faste merkevare, og bytter
 * varer i handlelisten som ikke er handlet ennå (den generelle varen eller en annen merkevare) over til valget.
 */
export async function setProductPref(
  familyId: string,
  memberId: string,
  generic: Product,
  chosen: Product,
) {
  const supabase = getSupabase();
  const { error } =
    chosen.id === generic.id
      ? await supabase.from("family_product_prefs").delete().eq("family_id", familyId).eq("generic_id", generic.id)
      : await supabase.from("family_product_prefs").upsert(
          {
            family_id: familyId,
            generic_id: generic.id,
            product_id: chosen.id,
            updated_by: memberId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "family_id,generic_id" },
        );
  if (error) return error.message;
  const variants = await loadVariants(generic.id);
  const ids = [generic.id, ...variants.map((v) => v.id)].filter((id) => id !== chosen.id);
  const { error: e2 } = await supabase
    .from("shopping_items")
    .update({ product_id: chosen.id, name: productLabel(chosen) })
    .eq("family_id", familyId)
    .eq("status", "needed")
    .in("product_id", ids);
  return e2?.message ?? null;
}

/** Bytter produktet (og navnet) på varer i handlelisten. */
export async function switchItems(ids: string[], chosen: Product) {
  if (!ids.length) return null;
  const { error } = await getSupabase()
    .from("shopping_items")
    .update({ product_id: chosen.id, name: productLabel(chosen) })
    .in("id", ids);
  return error?.message ?? null;
}
