import type { SupabaseClient } from "@supabase/supabase-js";
import type { Product } from "@/lib/types";
import { stripBrand } from "@/lib/brands";

/**
 * Kobler varenavn fra en oppskrift til det generelle vareregisteret (products.kind = 'generic'),
 * så handlelisten kan regne pakker. Prøver navnet, entall/flertall, og navnet uten farge/størrelse
 * («Gul paprika» → «Paprika», «Tomat» → «Tomater»).
 */
const ADJ = /^(?:gul|gule|rød|røde|grønn|grønne|hvit|hvite|fersk|ferske|frossen|frosne|liten|små|stor|store|økologisk|økologiske|frisk|friske|søt|søte)\s+/i;

/** Navn i oppskrifter som betyr en generell vare med et annet navn i registeret. */
const SYNONYMS: Record<string, string> = {
  meierismør: "smør",
  "usaltet smør": "smør",
  "lett rømme": "lettrømme",
  "creme fraiche": "crème fraîche",
  "crème fraiche": "crème fraîche",
  "lett melk": "lettmelk",
  "hel melk": "helmelk",
  gulrot: "gulrøtter",
};

function variants(name: string): string[] {
  // «Lettrømme 18 %» → «lettrømme»
  let base = stripBrand(name).toLowerCase().replace(/\s*\d+(?:[.,]\d+)?\s*%$/, "").trim();
  base = SYNONYMS[base] ?? base;
  const out: string[] = [];
  const add = (v: string) => {
    if (v.length >= 2 && !out.includes(v)) out.push(v);
  };
  const stems = [base];
  let stripped = base;
  while (ADJ.test(stripped)) stripped = stripped.replace(ADJ, "");
  if (stripped !== base) stems.push(stripped);
  for (const s of stems) {
    add(s);
    add(`${s}er`);
    add(`${s}r`);
    if (s.endsWith("er")) add(s.slice(0, -2));
    if (s.endsWith("r")) add(s.slice(0, -1));
  }
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Generic = Product;

export async function matchGenericProducts(
  db: SupabaseClient,
  lines: { name: string; quantity?: string | null }[],
): Promise<(Generic | null)[]> {
  const all = lines.map((l) => variants(l.name));
  const names = [...new Set(all.flat())];
  if (!names.length) return lines.map(() => null);
  const { data } = await db
    .from("products")
    .select("*")
    .eq("kind", "generic")
    .in("name", [...names, ...names.map(cap)]);
  const byName = new Map(((data as Generic[]) ?? []).map((p) => [p.name.toLowerCase(), p]));
  return lines.map((l, i) => {
    const p = all[i].map((v) => byName.get(v)).find(Boolean) ?? null;
    if (!p) return null;
    // «4 stk kyllingfilet» mot en pakke på 400 g gir feil antall pakker – ikke koble
    const pieces = /\bstk\b/i.test(l.quantity ?? "");
    if (pieces && p.unit && p.unit !== "stk") return null;
    return p;
  });
}
