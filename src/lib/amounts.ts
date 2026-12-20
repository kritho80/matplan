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

/**
 * Pakningsstørrelsen til et produkt i grunnenhet. Generelle varer har ingen pakning
 * (Thomas 2026-12-20: «Kyllingfilet» har ingen vekt som vare) – bare mengden fra oppskriften gjelder.
 */
export function packSize(
  p: (Pick<Product, "amount" | "unit"> & { kind?: Product["kind"] }) | null | undefined,
): Amount | null {
  if (!p?.amount || !p.unit || p.kind === "generic") return null;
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
