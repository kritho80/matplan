import { convertForPack, formatAmount, packSize, packsFor, type Amount } from "@/lib/amounts";
import { guessCategory, type StoreCategoryId } from "@/lib/categories";
import { findInRegistry, type Registry } from "@/lib/registry";
import type { MealIngredient, Product, ShoppingItem } from "@/lib/types";
import type { ProductPrefs, WeekMeal } from "@/lib/week-sync";

/**
 * Hva blir til overs av det familien må kjøpe til en ukes middager?
 * Per vare: hele pakker (eller hele stykk) som må kjøpes, minus det middagene bruker til sammen.
 * Vi gjetter ikke på pakningsstørrelser: varer som ikke kan regnes ut, står i `unknown`.
 */

export type Leftover = {
  key: string;
  name: string;
  category: StoreCategoryId;
  /** Til visning: «2 pk à 400 g», «3 stk» */
  bought: string;
  used: string;
  left: string;
  /** Mengden bygger på en gjennomsnittsvekt eller omregning fra skjeer og dl */
  approx: boolean;
  /** Holder seg dårlig (fersk, eller åpnet boks) */
  soon: boolean;
  meals: string[];
};

export type UnknownLeftover = {
  key: string;
  name: string;
  quantity: string | null;
  reason: "Mangler mengde" | "Mangler pakningsstørrelse" | "Mengden kan ikke regnes om";
};

export type WeekLeftovers = { left: Leftover[]; unknown: UnknownLeftover[]; usedUp: number };

/**
 * Gjennomsnittlig vekt per stykk (middels, med skall) for varer som står i stykk i oppskrifter og selges i gram.
 * Kilde: Helsedirektoratet, «Mål, vekt og porsjonsstørrelser for matvarer».
 */
const PIECE_GRAMS: Record<string, number> = {
  poteter: 65,
  gulrøtter: 90,
  "gul løk": 170,
  kyllingfilet: 175,
};

const PACK_UNITS = new Set(["pk", "pakke", "pakker", "boks", "bokser", "pose", "poser", "beger", "glass", "flaske", "flasker", "kartong", "brett", "nett", "tube"]);

/** Vann fra springen kjøpes ikke. */
const TAP_WATER = /^(?:(?:kokende|kaldt|varmt|lunkent)\s+)?vann$/i;
/** En annen vare enn den ferske som er nevnt i navnet («Marinerte soltørket tomat» er ikke tomater). */
const PROCESSED = /tørket|syltet|hermetisk|pulver|saus|suppe|buljong/i;

const FRESH: StoreCategoryId[] = ["frukt", "brod", "kjott", "fisk", "palegg", "meieri", "ost"];
/** Holder seg lenge selv om kategorien ellers er fersk. */
const KEEPS = /potet|løk$|kålrot|gulrøtter|egg$|^smør$|margarin|knekkebrød|flatbrød|honning|syltetøy/i;
/** Tørrvarer og sauser som må brukes når de er åpnet. */
const OPENED = /på boks|hakkede tomater|passata|kokosmelk|tomatpuré|bønner|kikerter|pesto|salsa|tacosaus/i;

/** Regnefeil og småslanter under dette (andel av det som er kjøpt) teller som brukt opp. */
const NEGLIGIBLE = 0.05;

function num(s: string) {
  return Number(s.replace(",", "."));
}

/** Pakningsstørrelsen, ev. lest fra navnet på en merkevare («Tine Lettmelk 0,5% fett 1,75l»). */
function packOf(p: Product | null): Amount | null {
  const pack = packSize(p);
  if (pack || !p || p.kind !== "branded") return pack;
  const m = p.name.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|dl|ml|l)\b/gi)?.at(-1)?.match(/^([\d.,]+)\s*(\w+)$/);
  return m ? packSize({ amount: num(m[1]), unit: m[2].toLowerCase() as Product["unit"] }) : null;
}

type Use = Amount & { approx?: boolean };

/** Mengden i en ingredienslinje, i samme enhet som pakningen. Uten pakning: gram, ml eller stykk som skrevet. */
export function usedAmount(quantity: string, name: string, pack: Amount | null): Use | null {
  const q = quantity.trim().toLowerCase();
  // «2–3 stk»: regn med det meste
  const m = q.match(/^(?:\d+(?:[.,]\d+)?\s*[–-]\s*)?(\d*[.,]?\d+)\s*([a-zæøå]+)?\.?$/);
  if (!m) return null;
  const n = num(m[1]);
  const unit = m[2];
  if (!(n > 0)) return null;
  const piece = PIECE_GRAMS[name.toLowerCase()];

  if (unit && PACK_UNITS.has(unit)) return pack ? { value: n * pack.value, base: pack.base } : { value: n, base: "stk" };

  if (!unit || unit === "stk") {
    if (!pack) return !unit && n >= 20 ? { value: n, base: "g" } : { value: n, base: "stk" };
    if (pack.base === "stk") {
      // «0,5» og «1» uten enhet er pakker («1» tortillalefser), ellers stykk. Egg telles alltid i stykk
      const packs = !unit && n <= 1 && !/^egg$/i.test(name);
      return { value: packs ? n * pack.value : n, base: "stk" };
    }
    if (piece && (unit || n >= 2) && n < 50) return { value: n * piece, base: "g", approx: true };
    if (unit) return null;
    // Tall uten enhet: «0,5» og «2» er pakker, «400» er gram (som i handlelisten)
    return { value: n >= 10 ? n : n * pack.value, base: pack.base };
  }

  const direct = packSize({ amount: n, unit: unit as Product["unit"] });
  if (direct && (!pack || direct.base === pack.base)) return direct;
  const converted = convertForPack(q.replace(/^.*[–-]\s*/, ""), pack, name);
  if (converted) return { ...converted, approx: true };
  // «200 g» crème fraîche mot et beger i dl: omtrent like mye
  if (direct?.base === "g" && pack?.base === "ml") return { value: direct.value, base: "ml", approx: true };
  return null;
}

function round(a: Amount): Amount {
  if (a.base === "stk") return a;
  const step = a.value >= 100 ? 10 : 5;
  return { ...a, value: Math.max(step, Math.round(a.value / step) * step) };
}

/** «½ stk», «2,5 stk», «190 g» */
function show(a: Amount) {
  if (a.base === "stk") {
    const v = Math.round(a.value * 100) / 100;
    const f = { 0.25: "¼", 0.5: "½", 0.75: "¾" }[v % 1];
    return f ? `${Math.floor(v) || ""}${f} stk` : formatAmount(a);
  }
  return formatAmount(a);
}

export function computeLeftovers(
  meals: WeekMeal[],
  ingredients: MealIngredient[],
  items: ShoppingItem[],
  prefs: ProductPrefs,
  registry: Registry,
): WeekLeftovers {
  const mealById = new Map(meals.map((m) => [m.id, m]));
  const itemByIng = new Map(items.flatMap((i) => (i.meal_ingredient_id ? [[i.meal_ingredient_id, i] as const] : [])));
  const genericById = new Map(registry.products.map((p) => [p.id, p]));

  type Group = { name: string; category: StoreCategoryId; pack: Amount | null; lines: MealIngredient[] };
  const groups = new Map<string, Group>();
  for (const ing of ingredients) {
    const item = itemByIng.get(ing.id);
    // Det familien har fra før, må ikke kjøpes
    if (!mealById.has(ing.meal_entry_id) || ing.pantry || item?.status === "have" || TAP_WATER.test(ing.name.trim()))
      continue;
    const linked = ing.product ?? (PROCESSED.test(ing.name) ? null : findInRegistry(ing.name, registry));
    const generic = genericById.get(linked?.generic_id ?? linked?.id ?? "") ?? null;
    const brand = item?.product?.kind === "branded" ? item.product : (prefs[generic?.id ?? ""] ?? linked);
    const base = generic ?? linked;
    const key = base?.id ?? `n:${ing.name.trim().toLowerCase()}`;
    const g = groups.get(key) ?? {
      name: base?.name ?? ing.name,
      category: guessCategory(base?.name ?? ing.name, base?.category),
      pack: null,
      lines: [],
    };
    g.pack ??= packOf(brand) ?? packOf(generic);
    g.lines.push(ing);
    groups.set(key, g);
  }

  const left: (Leftover & { order: number })[] = [];
  const unknown: UnknownLeftover[] = [];
  let usedUp = 0;
  for (const [key, g] of groups) {
    const uses = g.lines.map((l) => (l.quantity ? usedAmount(l.quantity, g.name, g.pack) : null));
    const sameBase = uses.every((u) => u && u.base === uses[0]?.base);
    if (!sameBase || (!g.pack && uses[0]!.base !== "stk")) {
      const missing = g.lines.some((l) => !l.quantity);
      unknown.push({
        key,
        name: g.name,
        quantity: g.lines.map((l) => l.quantity).filter(Boolean).join(" + ") || null,
        reason: missing ? "Mangler mengde" : g.pack ? "Mengden kan ikke regnes om" : "Mangler pakningsstørrelse",
      });
      continue;
    }
    const used: Amount = { value: uses.reduce((s, u) => s + u!.value, 0), base: uses[0]!.base };
    // Uten pakning er varen løs, og kjøpes i hele stykk
    const pack = g.pack ?? { value: 1, base: "stk" as const };
    const packs = g.pack && g.pack.value > 1 ? packsFor(used, pack)! : Math.ceil(used.value / pack.value - 1e-9);
    const bought: Amount = { value: packs * pack.value, base: pack.base };
    const rest: Amount = { value: bought.value - used.value, base: pack.base };
    if (rest.value <= bought.value * NEGLIGIBLE) {
      usedUp += 1;
      continue;
    }
    // Resten følger av den avrundede mengden, så tallene på siden går opp
    const usedShown = round(used);
    const leftShown = usedShown.value < bought.value ? { ...rest, value: bought.value - usedShown.value } : round(rest);
    left.push({
      key,
      name: g.name,
      category: g.category,
      bought: g.pack ? `${packs} pk à ${formatAmount(pack)}` : `${packs} stk`,
      used: show(usedShown),
      left: show(leftShown),
      approx: uses.some((u) => u!.approx),
      soon: (FRESH.includes(g.category) && !KEEPS.test(g.name)) || OPENED.test(g.name),
      meals: [...new Set(g.lines.map((l) => mealById.get(l.meal_entry_id)!.title))],
      order: rest.value / bought.value,
    });
  }
  // Størst andel til overs først
  left.sort((a, b) => b.order - a.order || a.name.localeCompare(b.name, "nb"));
  unknown.sort((a, b) => a.name.localeCompare(b.name, "nb"));
  return { left, unknown, usedUp };
}
