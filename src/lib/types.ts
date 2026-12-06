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
  created_by: string | null;
};

export type ShoppingItem = {
  id: string;
  family_id: string;
  name: string;
  quantity: string | null;
  category: string | null;
  meal_entry_id: string | null;
  status: ItemStatus;
  oda_product_id: number | null;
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
