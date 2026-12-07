/** Hovedkategori for en rett, vist som ikon foran navnet i menyen og rettebanken. */
export const DISH_CATEGORIES = [
  { id: "kjott", label: "Kjøtt", emoji: "🥩" },
  { id: "kylling", label: "Kylling", emoji: "🍗" },
  { id: "fisk", label: "Fisk og sjømat", emoji: "🐟" },
  { id: "vegetar", label: "Vegetar", emoji: "🥦" },
  { id: "pasta", label: "Pasta", emoji: "🍝" },
  { id: "pizza", label: "Pizza", emoji: "🍕" },
  { id: "taco", label: "Taco og meksikansk", emoji: "🌮" },
  { id: "asiatisk", label: "Asiatisk", emoji: "🍜" },
  { id: "suppe", label: "Suppe og gryte", emoji: "🍲" },
  { id: "burger", label: "Burger og pølser", emoji: "🍔" },
  { id: "annet", label: "Annet", emoji: "🍽️" },
] as const;

export type DishCategoryId = (typeof DISH_CATEGORIES)[number]["id"];

export const DISH_CATEGORY_BY_ID = Object.fromEntries(DISH_CATEGORIES.map((c) => [c.id, c])) as Record<
  DishCategoryId,
  (typeof DISH_CATEGORIES)[number]
>;

export function isDishCategory(v: unknown): v is DishCategoryId {
  return typeof v === "string" && v in DISH_CATEGORY_BY_ID;
}

// Rekkefølgen betyr noe: «typen» rett (pizza, taco, pasta …) slår hovedråvaren.
const RULES: [DishCategoryId, RegExp][] = [
  ["pizza", /pizza|calzone/],
  ["taco", /taco|burrito|tortilla|quesadilla|nachos|fajita|enchilada|chili con carne/],
  ["burger", /burger|pølse|hotdog|pølser/],
  ["pasta", /pasta|spaghetti|lasagne|lasagna|makaroni|penne|tagliatelle|fusilli|carbonara|bolognese|dolmio|ravioli|tortellini|gnocchi/],
  ["asiatisk", /wok|nudler|noodle|sushi|curry|tikka|teriyaki|pad thai|ramen|thai|indisk|dal\b|dahl|biryani|vårrull/],
  ["fisk", /fisk|laks|torsk|sei\b|seifilet|ørret|makrell|reker|scampi|tunfisk|hyse|kveite|sjømat|skalldyr|blåskjell|fiskekake|fiskepinne|fiskegrateng|klippfisk|bacalao/],
  ["kylling", /kylling|kalkun|chicken/],
  ["kjott", /kjøtt|biff|entrecôte|entrecote|svin|ribbe|kotelett|karbonade|kjøttdeig|kjøttkake|kjøttbolle|lam|elg|hjort|reinsdyr|bacon|skinke|koteletter|pinnekjøtt|steik|indrefilet|ytrefilet|kebab/],
  ["suppe", /suppe|gryte|lapskaus|stuing|fårikål/],
  ["vegetar", /vegetar|vegansk|vegan|linse|kikert|bønne|tofu|falafel|halloumi|grønnsak|omelett|grøt|pannekake|vafler|ostesmørbrød/],
];

/** Gjett kategori ut fra navnet på retten (og eventuelt ingrediensene). */
export function guessDishCategory(name: string, ingredients: string[] = []): DishCategoryId | null {
  const n = name.toLowerCase();
  for (const [id, re] of RULES) if (re.test(n)) return id;
  const ing = ingredients.join(" ").toLowerCase();
  if (!ing) return null;
  for (const [id, re] of RULES) if (["fisk", "kylling", "kjott"].includes(id) && re.test(ing)) return id;
  return null;
}

/** Ikonet for en rett: valgt kategori, ellers gjettet ut fra navnet. */
export function dishEmoji(category: string | null | undefined, name: string, ingredients: string[] = []): string | null {
  const id = isDishCategory(category) ? category : guessDishCategory(name, ingredients);
  return id ? DISH_CATEGORY_BY_ID[id].emoji : null;
}
