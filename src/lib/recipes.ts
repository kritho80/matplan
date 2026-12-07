import { parseItemLine } from "@/lib/items";
import type { IngredientDraft } from "@/lib/dishes";

/** Oppskrift hentet fra en lenke (fra /api/recipes/import). */
export type ImportedRecipe = {
  name: string;
  url: string;
  servings: number | null;
  image: string | null;
  minutes: number | null;
  ingredients: string[];
  source: string;
};

export async function importRecipe(
  url: string,
): Promise<ImportedRecipe | { error: string }> {
  try {
    const res = await fetch("/api/recipes/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const json = await res.json();
    if (!res.ok)
      return { error: json.error ?? "Klarte ikke å hente oppskriften." };
    return json as ImportedRecipe;
  } catch {
    return { error: "Fikk ikke kontakt med serveren." };
  }
}

/** Ingredienslinjene fra oppskriften som linjer i skjemaet («400 g kjøttdeig» → Kjøttdeig · 400 g). */
export function recipeDrafts(r: ImportedRecipe): IngredientDraft[] {
  return r.ingredients
    .map((line) => parseItemLine(line))
    .filter((p): p is { name: string; quantity: string | null } => !!p)
    .map((p) => ({
      name: p.name.charAt(0).toUpperCase() + p.name.slice(1),
      quantity: p.quantity,
      pantry: false,
    }));
}
