import { addDays, fromISO, toISO } from "@/lib/dates";
import { allergyHits, allergyTerms, type AllergyTerm } from "@/lib/allergens";
import { fixedDays } from "@/lib/planning-notes";
import { QUICK_MINUTES } from "@/lib/day-notes";
import { formatAvg, summarize } from "@/lib/ratings";
import type { DishRating } from "@/lib/types";
import {
  guessDishCategory,
  isDishCategory,
  type DishCategoryId,
} from "@/lib/dish-categories";
import type { Dish, Member } from "@/lib/types";

/** Middager rundt datoen som forslagene tar hensyn til. */
export type NearbyMeal = {
  date: string;
  title: string;
  dish_id: string | null;
  dish?: { category: string | null } | null;
};

export type Suggestion = { dish: Dish; reason: string };

const RECENT_DAYS = 14;

/**
 * Forslag fra rettebanken for en hel uke: én rett per dag som trenger middag (tar hensyn til dagen, f.eks.
 * «taco hver fredag» og treningsdager), og så noen ekstra å velge mellom. Samme rett foreslås bare én gang.
 */
export function suggestWeekDishes({
  days,
  count,
  nearby,
  ...rest
}: Omit<Parameters<typeof suggestDishes>[0], "date" | "exclude" | "quick" | "count"> & {
  days: { date: string; quick: boolean }[];
  count: number;
}): (Suggestion & { date: string | null })[] {
  const out: (Suggestion & { date: string | null })[] = [];
  const exclude = new Set<string>();
  const planned = [...nearby];
  for (const { date, quick } of days) {
    const [s] = suggestDishes({ ...rest, date, quick, nearby: planned, exclude, count: 1 });
    if (!s) continue;
    out.push({ ...s, date });
    exclude.add(s.dish.id);
    planned.push({ date, title: s.dish.name, dish_id: s.dish.id, dish: { category: s.dish.category } });
  }
  if (days.length && out.length < count)
    for (const s of suggestDishes({ ...rest, date: days[0].date, nearby, exclude, count: count - out.length }))
      out.push({ ...s, date: null });
  return out;
}

export function dishCategory(
  d: Pick<Dish, "category" | "name">,
  ingredients: string[] = [],
): DishCategoryId | null {
  return isDishCategory(d.category)
    ? d.category
    : guessDishCategory(d.name, ingredients);
}

function words(list: string[]) {
  return list.map((w) => w.trim().toLowerCase()).filter((w) => w.length > 1);
}

function dishText(d: Dish) {
  return [d.name, ...(d.dish_ingredients ?? []).map((i) => i.name)]
    .join(" ")
    .toLowerCase();
}

/** Allergener i retten (fra produktene) pluss navn på ingredienser. */
function hasAllergy(d: Dish, terms: AllergyTerm[]) {
  if (!terms.length) return false;
  const productAllergens = (d.dish_ingredients ?? []).flatMap(
    (i) => i.product?.allergens ?? [],
  );
  return allergyHits(dishText(d), terms, productAllergens).length > 0;
}

/**
 * Regelbaserte forslag fra rettebanken for én dag:
 * ikke servert nylig, ikke samme kategori som dagene rundt, ingen allergener, unngår «liker ikke»,
 * og retter som brukes ofte eller som noen liker kommer først (med litt tilfeldighet).
 */
export function suggestDishes({
  dishes,
  date,
  nearby,
  members,
  familyId,
  exclude = new Set<string>(),
  count = 3,
  ratings = [],
  notes = "",
  favorites = new Set<string>(),
  quick = false,
}: {
  dishes: Dish[];
  date: string;
  nearby: NearbyMeal[];
  members: Member[];
  familyId: string;
  exclude?: Set<string>;
  count?: number;
  /** Familiens stjerner: høyt snitt løftes opp, 1–2 stjerner foreslås ikke */
  ratings?: DishRating[];
  /** Familiens faste regler (fritekst), f.eks. «taco hver fredag» */
  notes?: string;
  /** Retter i familiens forslagsbank (♥) løftes litt opp */
  favorites?: Set<string>;
  /** Dagskommentaren sier at middagen må gå fort (f.eks. «hockeytrening») */
  quick?: boolean;
}): Suggestion[] {
  const fixed = fixedDays(notes)[(fromISO(date).getDay() + 6) % 7] ?? [];
  const d0 = fromISO(date);
  const from = toISO(addDays(d0, -RECENT_DAYS));
  const to = toISO(addDays(d0, RECENT_DAYS));
  const recent = nearby.filter(
    (m) => m.date >= from && m.date <= to && m.date !== date,
  );
  const recentIds = new Set(recent.map((m) => m.dish_id).filter(Boolean));
  const recentNames = new Set(recent.map((m) => m.title.trim().toLowerCase()));
  const neighbours = new Set(
    nearby
      .filter(
        (m) =>
          m.date === toISO(addDays(d0, -1)) || m.date === toISO(addDays(d0, 1)),
      )
      .map((m) =>
        isDishCategory(m.dish?.category)
          ? m.dish!.category
          : guessDishCategory(m.title),
      )
      .filter(Boolean),
  );
  // De 14 allergenene utvides til vanlige ingredienser («melk» → fløte, ost …)
  const allergies = allergyTerms(members);
  const dislikes = words(members.flatMap((m) => m.dislikes ?? []));
  const likes = words(members.flatMap((m) => m.likes ?? []));

  const scored: {
    dish: Dish;
    score: number;
    reason: string;
    cat: DishCategoryId | null;
  }[] = [];
  for (const d of dishes) {
    if (exclude.has(d.id)) continue;
    if (
      recentIds.has(d.id) ||
      (d.copied_from && recentIds.has(d.copied_from)) ||
      recentNames.has(d.name.trim().toLowerCase())
    )
      continue;
    if (d.last_used_on && d.last_used_on >= from && d.last_used_on <= to)
      continue;
    if (hasAllergy(d, allergies)) continue;
    const text = dishText(d);
    if (dislikes.some((w) => text.includes(w))) continue;
    const cat = dishCategory(
      d,
      (d.dish_ingredients ?? []).map((i) => i.name),
    );
    const liked = likes.find((w) => text.includes(w));
    const stars = summarize(ratings, { dishId: d.id, url: d.url }).avg;
    if (stars !== null && stars < 2.5) continue;
    let score = Math.log2(1 + (d.times_used ?? 0)) + Math.random() * 1.5;
    if (liked) score += 2;
    const favorite = favorites.has(d.id);
    if (favorite) score += 1.5;
    if (stars !== null) score += (stars - 3) * 1.5;
    const rule = fixed.find((w) => text.includes(w) || cat === w);
    if (rule) score += 6;
    if (d.family_id === familyId) score += 0.5;
    if (cat && neighbours.has(cat)) score -= 3;
    const fast = d.kind === "ready_meal" || (d.minutes !== null && d.minutes <= QUICK_MINUTES);
    if (quick) score += fast ? 4 : d.minutes !== null && d.minutes > 45 ? -4 : 0;
    const reason = rule
      ? `Fast: ${rule} denne dagen`
      : quick && fast
      ? d.minutes ? `Rask: ${d.minutes} min` : "Rask: ferdigrett"
      : stars !== null && stars >= 4
      ? `★ ${formatAvg(stars)} hos dere`
      : favorite
      ? "♥ Fra forslagsbanken"
      : liked
      ? `Noen liker ${liked}`
      : d.times_used >= 3
        ? `Laget ${d.times_used} ganger`
        : d.family_id !== familyId
          ? "Fra fellesbanken"
          : d.times_used > 0 || d.last_used_on
            ? "Ikke laget på en stund"
            : "Ikke prøvd ennå";
    scored.push({ dish: d, score, reason, cat });
  }
  scored.sort((a, b) => b.score - a.score);

  // Ulike kategorier blant forslagene når det går
  const picked: typeof scored = [];
  const cats = new Set<string>();
  for (const s of scored) {
    if (picked.length >= count) break;
    if (s.cat && cats.has(s.cat)) continue;
    picked.push(s);
    if (s.cat) cats.add(s.cat);
  }
  for (const s of scored) {
    if (picked.length >= count) break;
    if (!picked.includes(s)) picked.push(s);
  }
  return picked.map(({ dish, reason }) => ({ dish, reason }));
}
