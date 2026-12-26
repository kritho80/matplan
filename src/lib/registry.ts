import type { SupabaseClient } from "@supabase/supabase-js";
import type { Product } from "@/lib/types";
import { stripBrand } from "@/lib/brands";
import { guessCategory, type StoreCategoryId } from "@/lib/categories";

/**
 * Oppslag i det generelle vareregisteret (products.kind = 'generic') ut fra navn:
 * - `findExact()`: samme vare, også med annen skrivemåte («Avocado», «cherry tomat», «brokoli»). Kobles automatisk.
 * - `findInRegistry()`: i tillegg varer som er nevnt i teksten («Ca. 2 ts salt» → Salt). Brukes bare til kategori.
 * - `suggestSpelling()`: varer som ligner («cherry tomtat» → Cherrytomater). Vi spør, og kobler aldri selv.
 */
export type Registry = {
  products: Product[];
  byName: Map<string, Product>;
  byKey: Map<string, Product>;
};

/** Beskrivelser foran varen: «Gul paprika» → «Paprika». */
const ADJ = /^(?:gul|gule|rød|røde|grønn|grønne|hvit|hvite|fersk|ferske|frossen|frosne|liten|små|stor|store|økologisk|økologiske|frisk|friske|søt|søte)\s+/i;

/** Navn som betyr en generell vare med et annet navn i registeret. */
const SYNONYMS: Record<string, string> = {
  meierismør: "smør",
  "usaltet smør": "smør",
  "lett rømme": "lettrømme",
  "creme fraiche": "crème fraîche",
  "crème fraiche": "crème fraîche",
  "lett melk": "lettmelk",
  "hel melk": "helmelk",
  gulrot: "gulrøtter",
  sjampinjong: "champignon",
};

/** Hverdagsord som ikke er én bestemt vare, men som står i samme hylle som en vare i registeret. Brukes bare til kategori. */
const SAME_SHELF: Record<string, string> = {
  løk: "gul løk", hvitløksfedd: "hvitløk", chili: "rød chili", persille: "fersk persille", koriander: "fersk koriander",
  basilikum: "fersk basilikum", dill: "fersk dill", selleri: "stangselleri", kål: "hodekål", salat: "isbergsalat",
  laks: "laksefilet", torsk: "torskefilet", sei: "seifilet", kylling: "hel kylling", indrefilet: "indrefilet av svin",
  ribbe: "svineribbe", pølse: "wienerpølser", pølser: "wienerpølser", hamburger: "hamburgere", is: "iskrem", ost: "norvegia", feta: "fetaost", fløte: "matfløte", yoghurt: "yoghurt naturell",
  brød: "grovbrød", tortilla: "tortillalefser", ris: "jasminris", nudler: "eggnudler", bønner: "kidneybønner",
  linser: "røde linser", buljong: "kjøttbuljong", mel: "hvetemel", gjær: "tørrgjær", olje: "rapsolje", krydder: "tacokrydder",
  nøtter: "nøtteblanding", sjokolade: "melkesjokolade", chips: "potetgull", juice: "appelsinjuice", vann: "mineralvann",
  mais: "mais på boks", kaffe: "kaffe (filtermalt)", pizza: "frossen pizza", såpe: "håndsåpe", dopapir: "toalettpapir",
};

const clean = (name: string) =>
  stripBrand(name)
    .toLowerCase()
    .replace(/\s*\d+(?:[.,]\d+)?\s*%$/, "")
    .trim();

/** Nøkkel som er lik for ulike skrivemåter: uten mellomrom, bindestrek, aksenter og doble bokstaver, og c = k. */
export function spellingKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/å/g, "\u0001")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0001/g, "å")
    .replace(/[^a-zæøå0-9]/g, "")
    .replace(/c/g, "k")
    .replace(/(.)\1+/g, "$1");
}

/** Navnet, entall/flertall, og navnet uten farge/størrelse, mest nøyaktig først. */
function variants(name: string): string[] {
  const base = clean(name);
  const out: string[] = [];
  const add = (v: string) => {
    if (v.length >= 2 && !out.includes(v)) out.push(v);
  };
  const stems = [base];
  if (SYNONYMS[base]) stems.push(SYNONYMS[base]);
  let stripped = base;
  while (ADJ.test(stripped)) stripped = stripped.replace(ADJ, "");
  if (stripped !== base) stems.push(stripped, SYNONYMS[stripped] ?? stripped);
  for (const s of stems) {
    add(s);
    add(`${s}er`);
    add(`${s}r`);
    if (s.endsWith("er")) add(s.slice(0, -2));
    if (s.endsWith("r")) add(s.slice(0, -1));
  }
  return out;
}

export function buildRegistry(products: Product[]): Registry {
  const byName = new Map<string, Product>();
  const byKey = new Map<string, Product>();
  for (const p of products) {
    byName.set(p.name.toLowerCase(), p);
    const k = spellingKey(p.name);
    if (!byKey.has(k)) byKey.set(k, p);
  }
  return { products, byName, byKey };
}

let cache: { at: number; registry: Promise<Registry> } | null = null;

/** Henter alle generelle varer. Huskes i nettleseren i 5 minutter (aldri på serveren). */
export function loadRegistry(db: SupabaseClient): Promise<Registry> {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache.registry;
  const registry = (async () => {
    const { data, error } = await db.from("products").select("*").eq("kind", "generic").order("created_at").limit(1000);
    if (error) cache = null;
    return buildRegistry((data as Product[]) ?? []);
  })();
  if (typeof window !== "undefined") cache = { at: Date.now(), registry };
  return registry;
}

/** Samme vare i registeret, også når den er skrevet litt annerledes. */
export function findExact(name: string, reg: Registry): Product | null {
  const names = variants(name);
  for (const v of names) {
    const p = reg.byName.get(v);
    if (p) return p;
  }
  for (const v of names) {
    const k = spellingKey(v);
    const p = k.length >= 4 ? reg.byKey.get(k) : undefined;
    if (p) return p;
  }
  return null;
}

/** Som `findExact()`, men finner også en vare som er nevnt i teksten. Første vare i navnet gjelder («Laks i smør» → laks). */
export function findInRegistry(name: string, reg: Registry): Product | null {
  const exact = findExact(name, reg);
  if (exact) return exact;
  const words = clean(name)
    .split(/[,(]|\s(?:i|med|til|og|eller)\s/)[0]
    .split(/[^\p{L}-]+/u)
    .filter(Boolean);
  for (let from = 0; from < words.length; from++)
    for (let to = words.length; to > from; to--) {
      const part = words.slice(from, to).join(" ");
      const p = reg.byName.get(SAME_SHELF[part] ?? "") ?? findExact(part, reg);
      if (p) return p;
    }
  return null;
}

/** Antall feil mellom to ord (bokstav mangler, er for mye, er byttet ut eller har byttet plass). */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** «Mener du …?»: varer som ligner på et navn vi ikke kjenner. Tom liste når varen finnes eller ingenting ligner. */
export function suggestSpelling(name: string, reg: Registry, limit = 3): Product[] {
  if (findInRegistry(name, reg)) return [];
  let base = clean(name);
  const forms = [base];
  while (ADJ.test(base)) forms.push((base = base.replace(ADJ, "")));
  const typed = [...new Set(forms.map(spellingKey))].filter((k) => k.length >= 4);
  const hits: { p: Product; score: number }[] = [];
  for (const p of reg.products) {
    const n = p.name.toLowerCase();
    // Entall av flertallsnavn: «tomater» → «tomat»
    const targets = [n, ...(n.endsWith("er") ? [n.slice(0, -2), n.slice(0, -1)] : [])].map(spellingKey);
    let best = Infinity;
    for (const t of typed)
      for (const k of targets) {
        const max = Math.min(t.length, k.length) >= 8 ? 2 : 1;
        if (k.length < 4 || Math.abs(k.length - t.length) > max) continue;
        const dist = distance(t, k);
        if (dist <= max) best = Math.min(best, dist);
      }
    if (best < Infinity) hits.push({ p, score: best });
  }
  return hits
    .sort((a, b) => a.score - b.score || a.p.name.localeCompare(b.p.name, "nb"))
    // Samme vare med to skrivemåter i registeret («Avokado» og «Avocado») vises én gang
    .filter((h, i, all) => all.findIndex((x) => spellingKey(x.p.name) === spellingKey(h.p.name)) === i)
    .slice(0, limit)
    .map((h) => h.p);
}

/**
 * Butikkategorien til en vare i handlelisten. Vareregisteret bestemmer (Thomas 2026-12-26):
 * først produktet varen er koblet til, så en generell vare med samme navn. Ukjente varer blir «Annet».
 */
export function registryCategory(
  name: string,
  product: Pick<Product, "name" | "category"> | null | undefined,
  reg: Registry,
): StoreCategoryId {
  // Merkevarer kan ha butikkens egen kategoritekst («Lettmelk»), som oversettes til vår
  if (product) return guessCategory(product.name, product.category);
  const p = findInRegistry(name, reg);
  return p ? guessCategory(p.name, p.category) : "annet";
}

/** Registerets skrivemåte når det bare er skrivemåten som skiller («cherry tomater» → «Cherrytomater»). */
export function registryName(name: string, product: Pick<Product, "name"> | null): string {
  return product && spellingKey(name) === spellingKey(product.name) ? product.name : name;
}

/** Varen en linje kan kobles til automatisk, eller null. */
export function matchLine(line: { name: string; quantity?: string | null }, reg: Registry): Product | null {
  const p = findExact(line.name, reg);
  if (!p) return null;
  // «4 stk kyllingfilet» mot en pakke på 400 g gir feil antall pakker – ikke koble
  if (/\bstk\b/i.test(line.quantity ?? "") && p.unit && p.unit !== "stk") return null;
  return p;
}
