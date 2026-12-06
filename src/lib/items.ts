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
