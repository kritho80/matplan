import type { Family } from "@/lib/types";

/**
 * Kategorier familien kan be om når AI-en skal foreslå middag til én dag. Hvilke som vises, velges i
 * Familie → Planlegging og lagres i families.settings.suggestion_categories.
 */
export const SUGGEST_CATEGORIES = [
  { id: "fisk", label: "Fisk", ask: "3 middager med fisk eller sjømat" },
  { id: "kylling", label: "Kylling", ask: "3 middager med kylling" },
  { id: "kjott", label: "Kjøtt", ask: "3 middager med kjøtt (ikke kylling)" },
  { id: "vegetar", label: "Vegetar", ask: "3 vegetariske middager" },
  { id: "pasta", label: "Pasta", ask: "3 middager med pasta" },
  { id: "suppe", label: "Suppe", ask: "3 middager med suppe eller gryte" },
  { id: "pizza", label: "Pizza", ask: "3 middager med pizza" },
  { id: "taco", label: "Taco", ask: "3 middager med taco eller annen meksikansk mat" },
  { id: "asiatisk", label: "Asiatisk", ask: "3 asiatiske middager" },
  { id: "burger", label: "Burger", ask: "3 middager med burger eller pølser" },
] as const;

export type SuggestCategoryId = (typeof SUGGEST_CATEGORIES)[number]["id"];

const DEFAULT: SuggestCategoryId[] = ["fisk", "kylling", "kjott", "vegetar"];

/** Kategoriene familien har slått på, i fast rekkefølge. En tom liste betyr at alle er slått av. */
export function suggestCategories(family: Pick<Family, "settings"> | null | undefined) {
  const v = family?.settings?.suggestion_categories;
  const on: unknown[] = Array.isArray(v) ? v : DEFAULT;
  return SUGGEST_CATEGORIES.filter((c) => on.includes(c.id));
}
