import type { Product } from "@/lib/types";
import { parseCount } from "@/lib/items";

/** Mengde i grunnenhet: gram, milliliter eller stykk. */
export type Amount = { value: number; base: "g" | "ml" | "stk" };

const TO_BASE: Record<string, { base: Amount["base"]; factor: number }> = {
  g: { base: "g", factor: 1 },
  gram: { base: "g", factor: 1 },
  hg: { base: "g", factor: 100 },
  kg: { base: "g", factor: 1000 },
  ml: { base: "ml", factor: 1 },
  cl: { base: "ml", factor: 10 },
  dl: { base: "ml", factor: 100 },
  l: { base: "ml", factor: 1000 },
  liter: { base: "ml", factor: 1000 },
};

function num(s: string) {
  return Number(s.replace(",", "."));
}

/** «400 g», «0,4 kg», «2 dl», «1,5 l» → grunnenhet. «2», «2 stk» → stykk. Annet → null. */
export function parseAmount(quantity: string | null | undefined): Amount | null {
  const q = (quantity ?? "").trim().toLowerCase();
  const m = q.match(/^(\d+(?:[.,]\d+)?)\s*([a-zæøå]+)\.?$/);
  if (m && TO_BASE[m[2]]) {
    const t = TO_BASE[m[2]];
    return { value: num(m[1]) * t.factor, base: t.base };
  }
  const c = parseCount(quantity);
  return c ? { value: c.count, base: "stk" } : null;
}

/** Skjeer og mål i milliliter. */
const SPOONS: Record<string, number> = { ss: 15, ts: 5, krm: 1 };

/**
 * Gram per milliliter for varer som står i skjeer eller dl i oppskrifter, men kjøpes i gram
 * (Thomas 2026-12-20: smør i ss → gram i handlelisten). Første treff i navnet gjelder, så
 * lengre navn står først. Tall fra vanlige omregningstabeller (1 ss smør ≈ 15 g, 1 dl mel ≈ 60 g).
 */
const DENSITY: [RegExp, number][] = [
  [/peanøttsmør/, 1.05],
  [/smør|margarin|bremykt/, 1.0],
  [/potetmel|maisenna|maizena/, 0.65],
  [/hvetemel|sammalt|grovmel|rugmel|speltmel|mel\b/, 0.6],
  [/melis/, 0.6],
  [/brunt sukker|brunsukker/, 0.8],
  [/sukker/, 0.85],
  [/havregryn/, 0.35],
  [/kakao/, 0.4],
  [/revet ost|parmesan|ost/, 0.4],
  [/ris\b|jasminris|basmatiris|grøtris/, 0.85],
  [/salt/, 1.2],
  [/honning|sirup/, 1.4],
  [/tomatpuré/, 1.1],
  [/majones|sennep|ketchup/, 1.0],
  [/kokosmasse/, 0.35],
  [/nøtter|mandler/, 0.55],
];

function density(name: string): number | null {
  const n = name.toLowerCase();
  return DENSITY.find(([re]) => re.test(n))?.[1] ?? null;
}

/**
 * Mengde i skjeer eller volum («1,5 ss», «2 ts», «1 dl») for en vare som kjøpes i gram eller ml:
 * regnes om så handlelisten kan summere og regne pakker («1,5 ss smør» → 22,5 g). Uten pakning,
 * eller uten kjent tetthet for en vare i gram, blir mengden stående som tekst.
 */
export function convertForPack(quantity: string | null | undefined, pack: Amount | null, name: string): Amount | null {
  if (!pack || pack.base === "stk") return null;
  const q = (quantity ?? "").trim().toLowerCase();
  const m = q.match(/^(\d+(?:[.,]\d+)?)\s*([a-zæøå]+)\.?$/);
  if (!m) return null;
  const ml = SPOONS[m[2]] ? num(m[1]) * SPOONS[m[2]] : TO_BASE[m[2]]?.base === "ml" ? num(m[1]) * TO_BASE[m[2]].factor : null;
  if (ml === null) return null;
  if (pack.base === "ml") return { value: ml, base: "ml" };
  const d = density(name);
  return d ? { value: Math.round(ml * d * 10) / 10, base: "g" } : null;
}

/** Pakningsstørrelsen til et produkt i grunnenhet. */
export function packSize(p: Pick<Product, "amount" | "unit"> | null | undefined): Amount | null {
  if (!p?.amount || !p.unit) return null;
  if (p.unit === "stk") return { value: p.amount, base: "stk" };
  const t = TO_BASE[p.unit];
  return t ? { value: p.amount * t.factor, base: t.base } : null;
}

export function formatAmount(a: Amount) {
  const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
  if (a.base === "g") return a.value >= 1000 ? `${fmt(a.value / 1000)} kg` : `${fmt(a.value)} g`;
  if (a.base === "ml") return a.value >= 1000 ? `${fmt(a.value / 1000)} l` : a.value >= 100 ? `${fmt(a.value / 100)} dl` : `${fmt(a.value)} ml`;
  return `${fmt(a.value)} stk`;
}

/**
 * Hvor mange pakker trengs? Mengder i gram/ml regnes om med pakningsstørrelsen.
 * Rene antall («1», «2 stk») regnes som antall pakker, med mindre produktet selges i stykk (f.eks. egg 12 stk).
 */
export function packsFor(total: Amount, pack: Amount | null): number | null {
  if (total.base === "stk") {
    if (pack?.base === "stk" && pack.value > 1) return Math.ceil(total.value / pack.value);
    return total.value;
  }
  if (!pack || pack.base !== total.base) return null;
  return Math.max(1, Math.ceil(total.value / pack.value - 1e-9));
}
