/**
 * Tolker en linje som "400 g kjøttdeig", "2 stk paprika", "1 l melk" eller "Tacokrydder"
 * til { quantity, name }.
 */
const UNITS = ["g", "kg", "hg", "dl", "l", "cl", "ml", "stk", "pk", "pakke", "pakker", "boks", "bokser", "ss", "ts", "fedd", "bunt", "pose", "poser", "flaske", "flasker", "beger", "glass"];

export function parseItemLine(line: string): { name: string; quantity: string | null } | null {
  const s = line.replace(/^[-*•\s]+/, "").trim();
  if (!s) return null;
  const m = s.match(/^(\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?|½|¼|¾)\s*(\S+)?\s*(.*)$/);
  if (!m) return { name: s, quantity: null };
  const [, num, maybeUnit, rest] = m;
  if (maybeUnit && UNITS.includes(maybeUnit.toLowerCase().replace(/\.$/, "")) && rest) {
    return { quantity: `${num} ${maybeUnit}`, name: capitalize(rest.trim()) };
  }
  const name = [maybeUnit, rest].filter(Boolean).join(" ").trim();
  if (!name) return { name: s, quantity: null };
  return { quantity: num, name: capitalize(name) };
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const COUNT_UNITS = ["stk", "pk", "pakke", "pakker", "boks", "bokser", "pose", "poser", "flaske", "flasker", "beger", "glass", "brett", "kartong"];

/**
 * Antall som kan telles med + og −: tomt (= 1), «3» eller «2 stk»/«2 pk».
 * Mengder som «400 g» eller «1,5 l» telles ikke (da vises teksten som før).
 */
export function parseCount(quantity: string | null | undefined): { count: number; unit: string | null } | null {
  const q = (quantity ?? "").trim();
  if (!q) return { count: 1, unit: null };
  const m = q.match(/^(\d+)\s*([\p{L}.]+)?$/u);
  if (!m) return null;
  const unit = m[2]?.replace(/\.$/, "").toLowerCase() ?? null;
  if (unit && !COUNT_UNITS.includes(unit)) return null;
  return { count: Number(m[1]), unit: m[2] ?? null };
}

export function formatCount(count: number, unit: string | null) {
  return unit ? `${count} ${unit}` : String(count);
}
