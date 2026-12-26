import type { SupabaseClient } from "@supabase/supabase-js";
import type { Product } from "@/lib/types";
import { loadRegistry, matchLine } from "@/lib/registry";

/**
 * Kobler varenavn fra en oppskrift til det generelle vareregisteret, så handlelisten kan regne pakker.
 * Ukjente navn blir stående uten produkt (null).
 */
export async function matchGenericProducts(
  db: SupabaseClient,
  lines: { name: string; quantity?: string | null }[],
): Promise<(Product | null)[]> {
  if (!lines.length) return [];
  const reg = await loadRegistry(db);
  return lines.map((l) => matchLine(l, reg));
}
