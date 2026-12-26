import { getSupabase } from "@/lib/supabase/client";
import { productLabel } from "@/lib/products";
import { loadRegistry, registryCategory } from "@/lib/registry";
import type { ProductPrefs } from "@/lib/week-sync";
import type { FamilyList, FamilyListItem, Product, ShoppingItem } from "@/lib/types";

export type FamilyListWithItems = FamilyList & { items: FamilyListItem[] };

/** Familiens faste lister med varer, sortert på navn. */
export async function loadFamilyLists(familyId: string): Promise<FamilyListWithItems[]> {
  const { data } = await getSupabase()
    .from("family_lists")
    .select("*, items:family_list_items(*, product:products(*))")
    .eq("family_id", familyId);
  return ((data as FamilyListWithItems[]) ?? [])
    .map((l) => ({ ...l, items: [...(l.items ?? [])].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)) }))
    .sort((a, b) => a.name.localeCompare(b.name, "nb"));
}

export async function createFamilyList(familyId: string, memberId: string, name: string, emoji: string | null) {
  const { data, error } = await getSupabase()
    .from("family_lists")
    .insert({ family_id: familyId, created_by: memberId, name: name.trim(), emoji })
    .select("*")
    .single();
  return error ? { error: error.message } : (data as FamilyList);
}

export async function updateFamilyList(id: string, patch: { name?: string; emoji?: string | null }) {
  const { error } = await getSupabase().from("family_lists").update(patch).eq("id", id);
  return error?.message ?? null;
}

export async function deleteFamilyList(id: string) {
  const { error } = await getSupabase().from("family_lists").delete().eq("id", id);
  return error?.message ?? null;
}

export async function addFamilyListItem(
  list: FamilyListWithItems,
  item: { name: string; quantity?: string | null; product?: Product | null },
) {
  const position = Math.max(0, ...list.items.map((i) => i.position + 1));
  const { data, error } = await getSupabase()
    .from("family_list_items")
    .insert({
      list_id: list.id,
      family_id: list.family_id,
      product_id: item.product?.id ?? null,
      name: item.product ? productLabel(item.product) : item.name.trim(),
      quantity: item.quantity?.trim() || null,
      position,
    })
    .select("*, product:products(*)")
    .single();
  return error ? { error: error.message } : (data as FamilyListItem);
}

export async function removeFamilyListItem(id: string) {
  const { error } = await getSupabase().from("family_list_items").delete().eq("id", id);
  return error?.message ?? null;
}

/** Nøkkel for å se om en listevare allerede står i handlelisten (produkt, ellers navn). */
export function listItemKey(i: { product_id: string | null; name: string }) {
  return i.product_id ? `p:${i.product_id}` : `n:${i.name.trim().toLowerCase()}`;
}

/** Varen listelinjen blir i handlelisten: familiens faste merke for generelle varer. */
export function shoppingProductOf(i: FamilyListItem, prefs: ProductPrefs = {}): Product | null {
  if (!i.product) return null;
  return (i.product.kind === "generic" && prefs[i.product.id]) || i.product;
}

/** Nøkkel listelinjen får i handlelisten, etter bytte til fast merke. */
export function shoppingKeyOf(i: FamilyListItem, prefs: ProductPrefs = {}) {
  const p = shoppingProductOf(i, prefs);
  return listItemKey({ product_id: p?.id ?? null, name: p ? productLabel(p) : i.name });
}

export type ShoppingRef = Pick<ShoppingItem, "id" | "status" | "product_id" | "name" | "meal_entry_id">;

/** Varer i handlelisten (ikke handlet) per nøkkel. */
export function neededByKey(items: ShoppingRef[]) {
  const map = new Map<string, ShoppingRef[]>();
  for (const i of items) {
    if (i.status !== "needed") continue;
    const k = listItemKey(i);
    map.set(k, [...(map.get(k) ?? []), i]);
  }
  return map;
}

/** Fjerner varer fra handlelisten. */
export async function removeShoppingItems(ids: string[]) {
  if (!ids.length) return null;
  const { error } = await getSupabase().from("shopping_items").delete().in("id", ids);
  return error?.message ?? null;
}

/**
 * Legger varer fra en fast liste i handlelisten. Generelle varer byttes til familiens faste merke.
 * Returnerer radene som ble lagt inn.
 */
export async function addListItemsToShopping(
  familyId: string,
  memberId: string,
  items: FamilyListItem[],
  prefs: ProductPrefs = {},
): Promise<ShoppingItem[]> {
  if (!items.length) return [];
  const registry = await loadRegistry(getSupabase());
  const rows = items.map((i) => {
    const p = shoppingProductOf(i, prefs);
    return {
      name: p ? productLabel(p) : i.name,
      quantity: i.quantity || "1",
      product_id: p?.id ?? null,
      category: registryCategory(i.name, p, registry),
      family_id: familyId,
      added_by: memberId,
    };
  });
  const { data } = await getSupabase().from("shopping_items").insert(rows).select("*");
  return (data as ShoppingItem[]) ?? [];
}
