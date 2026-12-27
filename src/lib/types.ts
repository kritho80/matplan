export type Role = "admin" | "adult" | "child";
export type MealType = "breakfast" | "lunch" | "dinner" | "supper";
export type ItemStatus = "needed" | "have" | "bought";

export type Family = {
  id: string;
  name: string;
  default_servings: number;
  settings: Record<string, unknown>;
};

export type Member = {
  id: string;
  family_id: string;
  user_id: string | null;
  display_name: string;
  role: Role;
  color: string;
  avatar: string | null;
  allergies: string[];
  likes: string[];
  dislikes: string[];
  diet: string | null;
  notes: string | null;
};

export type MealEntry = {
  id: string;
  family_id: string;
  date: string; // YYYY-MM-DD
  meal_type: MealType;
  title: string;
  recipe_url: string | null;
  notes: string | null;
  servings: number | null;
  source: string;
  dish_id: string | null;
  created_by: string | null;
  /** Merket «handlet»: varene er kjøpt og middagen skal ikke i handlelisten */
  shopped_at?: string | null;
  shopped_by?: string | null;
  dish?: { image_url: string | null; category: string | null } | null;
};

export type ShoppingItem = {
  id: string;
  family_id: string;
  name: string;
  quantity: string | null;
  category: string | null;
  meal_entry_id: string | null;
  /** Ingrediensen på middagen varen ble lagt inn fra */
  meal_ingredient_id?: string | null;
  status: ItemStatus;
  oda_product_id: number | null;
  product_id: string | null;
  product?: Product | null;
  added_by: string | null;
  checked_by: string | null;
  checked_at: string | null;
  created_at: string;
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrator",
  adult: "Voksen",
  child: "Barn",
};

export type DishKind = "recipe" | "ready_meal";
export type DishVisibility = "private" | "global";

export type DishIngredient = {
  id: string;
  dish_id: string;
  family_id: string;
  name: string;
  quantity: string | null;
  pantry: boolean;
  oda_product_id: number | null;
  product_id: string | null;
  product?: Product | null;
  position: number;
};

export type Dish = {
  id: string;
  family_id: string;
  name: string;
  kind: DishKind;
  url: string | null;
  servings: number | null;
  notes: string | null;
  tags: string[];
  times_used: number;
  last_used_on: string | null;
  visibility: DishVisibility;
  shared_at: string | null;
  copied_from: string | null;
  dish_ingredients?: DishIngredient[];
  image_url: string | null;
  /** Hovedkategori, se src/lib/dish-categories.ts */
  category: string | null;
  /** Tidsbruk i minutter */
  minutes: number | null;
  /** Favoritt fra lenke: bare tittel, lenke og kategori. Ingrediensene hentes fra siden når retten brukes. */
  link_only: boolean;
};

export const DISH_KIND_LABEL: Record<DishKind, string> = {
  recipe: "Oppskrift",
  ready_meal: "Ferdigrett",
};

export type ProductUnit = "g" | "kg" | "ml" | "cl" | "dl" | "l" | "stk";
export type ProductSource = "manual" | "kassalapp" | "openfoodfacts";
/** generic = vare uten merke (f.eks. «Lettmelk»), som vi eier dataene til selv. */
export type ProductKind = "branded" | "generic";
export type PhotoSource = "unsplash" | "pexels";

/** Felles produktregister – delt mellom alle familier. */
export type Product = {
  id: string;
  name: string;
  brand: string | null;
  vendor: string | null;
  amount: number | null;
  unit: ProductUnit | null;
  category: string | null;
  image_url: string | null;
  /** Reservert for fotobilder av generelle varer senere (kolonnene finnes, brukes ikke ennå). */
  image_source?: PhotoSource | null;
  /** Fotografens navn og lenke til bildet (kreditering). */
  image_credit?: string | null;
  image_credit_url?: string | null;
  ean: string | null;
  allergens: string[];
  may_contain: string[];
  ingredients: string | null;
  description: string | null;
  source: ProductSource;
  kind: ProductKind;
  /** Med i den globale standardlisten for basisvarer. */
  staple_default: boolean;
  /** Merkevare: den generelle varen den er en variant av (f.eks. «Lettmelk»). */
  generic_id: string | null;
  external_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Husstandens basisvarer (salt, pepper …): merkes «Har» automatisk når de er ingredienser. */
export type FamilyStaple = {
  id: string;
  family_id: string;
  name: string;
  product_id: string | null;
  product?: Product | null;
  created_by: string | null;
  created_at: string;
};

/** Ingrediens på en middag i menyen. Legges i handlelisten per uke. */
export type MealIngredient = {
  id: string;
  family_id: string;
  meal_entry_id: string;
  name: string;
  quantity: string | null;
  product_id: string | null;
  product?: Product | null;
  pantry: boolean;
  position: number;
  created_at: string;
};

/** Middagsforslag fra familiens egen AI for en dag (lagres via MCP, velges i appen). */
export type MealSuggestion = {
  id: string;
  family_id: string;
  date: string;
  title: string;
  recipe_url: string | null;
  source: string | null;
  image_url: string | null;
  minutes: number | null;
  servings: number | null;
  reason: string | null;
  ingredients: { name: string; quantity: string | null }[];
  dish_id: string | null;
  position: number;
  created_at: string;
};

/** Forslag fra AI for en hel uke. Familien velger dag selv på /meny/[uke]/planlegg. */
export type WeekSuggestion = {
  id: string;
  family_id: string;
  week_start: string;
  title: string;
  recipe_url: string | null;
  source: string | null;
  reason: string | null;
  dish_id: string | null;
  /** Dagen forslaget passer best, bare et tips */
  suggested_date: string | null;
  position: number;
  created_at: string;
};

/** Stjerner (1–5) fra et familiemedlem på en rett i banken (dish_id) eller en oppskriftslenke (recipe_url). */
export type DishRating = {
  id: string;
  family_id: string;
  member_id: string;
  dish_id: string | null;
  recipe_url: string | null;
  rating: number;
  updated_at: string;
};

/** Kommentar for en dag i ukeplanen (f.eks. «Hockeytrening – rask rett»). no_dinner = trenger ikke middag. */
export type DayNote = {
  family_id: string;
  date: string;
  note: string;
  no_dinner: boolean;
  updated_by: string | null;
  updated_at: string;
};

/** Familiens faste liste, f.eks. «Standardvarer». */
export type FamilyList = {
  id: string;
  family_id: string;
  name: string;
  emoji: string | null;
  created_by: string | null;
  created_at: string;
};

export type FamilyListItem = {
  id: string;
  list_id: string;
  family_id: string;
  product_id: string | null;
  product?: Product | null;
  name: string;
  quantity: string | null;
  position: number;
  created_at: string;
};
