import { canonicalName, stripBrand } from "@/lib/brands";

/** Norske enheter (og vanlige varianter) → kortform. */
const UNIT_ALIASES: Record<string, string> = {
  g: "g", gr: "g", gram: "g", kg: "kg", kilo: "kg", hg: "hg",
  ml: "ml", cl: "cl", dl: "dl", desiliter: "dl", l: "l", liter: "l",
  stk: "stk", st: "stk", stykk: "stk", stykker: "stk",
  pk: "pk", pkt: "pk", pakke: "pk", pakker: "pk", pakning: "pk", pakninger: "pk",
  boks: "boks", bokser: "boks", ss: "ss", spiseskje: "ss", spiseskjeer: "ss",
  ts: "ts", teskje: "ts", teskjeer: "ts", krm: "krm", klype: "klype", klyper: "klype",
  fedd: "fedd", bunt: "bunt", bunter: "bunt", pose: "pose", poser: "pose",
  flaske: "flaske", flasker: "flaske", beger: "beger", glass: "glass", tube: "tube",
  neve: "neve", never: "neve", skive: "skive", skiver: "skive", kopp: "kopp", kopper: "kopp",
  kvast: "kvast", kvaster: "kvast", stilk: "stilk", stilker: "stilk", blad: "blad",
  dråpe: "dråpe", dråper: "dråpe", porsjon: "porsjon", porsjoner: "porsjon",
  kartong: "kartong", brett: "brett", nett: "nett", plate: "plate", plater: "plate",
  terning: "terning", terninger: "terning", rull: "rull",
};

const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };
const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])`;
const QTY_RE = new RegExp(String.raw`^(${NUM}(?:\s*[-–]\s*${NUM})?)\s*([\p{L}]+\.?)?\s*(.*)$`, "u");

function toNumber(s: string): number {
  const t = s.trim();
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = t.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  m = t.match(/^(\d+(?:[.,]\d+)?)?\s*([½¼¾⅓⅔⅛])?$/);
  if (m) return (m[1] ? Number(m[1].replace(",", ".")) : 0) + (m[2] ? FRACTIONS[m[2]] : 0);
  return NaN;
}

function formatNumber(n: number) {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

/** «1/2» → «0,5», «1½» → «1,5», «2-3» → «2–3». */
function normalizeNumber(raw: string) {
  const parts = raw.split(/\s*[-–]\s*/);
  const nums = parts.map(toNumber);
  if (nums.some((n) => !Number.isFinite(n))) return raw.trim();
  return nums.map(formatNumber).join("–");
}

/**
 * Tolker en linje som "400 g kjøttdeig", "2 stk paprika", "1 stykk rødløk", "½ ts salt", "1 l melk"
 * eller "Tacokrydder" til { quantity, name }. Enheter skrives på kortform («stykk» → «stk»).
 */
export function parseItemLine(line: string): { name: string; quantity: string | null } | null {
  const s = line.replace(/^[-*•\s]+/, "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  const m = s.match(QTY_RE);
  if (!m) return { name: capitalize(s), quantity: null };
  const [, rawNum, maybeUnit, rest] = m;
  const num = normalizeNumber(rawNum);
  const unit = maybeUnit ? UNIT_ALIASES[maybeUnit.toLowerCase().replace(/\.$/, "")] : undefined;
  if (unit && rest) return { quantity: `${num} ${unit}`, name: capitalize(rest.trim()) };
  const name = [maybeUnit, rest].filter(Boolean).join(" ").replace(/\s+([,;:)])/g, "$1").trim();
  if (!name) return { name: s, quantity: null };
  return { quantity: num, name: capitalize(name) };
}

const PREP_SUFFIX =
  /\s+(?:i\s+(?:små\s+|store\s+|tynne\s+|grove\s+)?(?:biter|bitar|terninger|skiver|strimler|båter|staver|ringer)|(?:fin|grov)?hakket|finsnittet|strimlet|revet|skrelt|presset|knust|oppskåret|delt|til\s+(?:steking|servering|pynt)|etter\s+smak|uten\s+skall)$/i;
/** Ett eller to ord før et tall: «varmrøkt 300 g laks». */
const LEAD_RE = /^([\p{L}][\p{L}-]*(?:\s+[\p{L}][\p{L}-]*)?)\s+((?:\d|[½¼¾⅓⅔⅛])(?![\d.,]*\s*%).*)$/u;
/** Størrelse og «valgfri» foran mengden tas bort («liten 1 stykk brokkoli» → Brokkoli, «valgfri 200 g sopp» → Sopp). */
const SIZE_WORDS = /^(?:valgfri|valgfritt|valgfrie|liten|lite|små|stor|stort|store|middels|ca\.?|cirka|omtrent)$/i;
/** «Lettmelk 1,0 % fett» → «Lettmelk» (kommaet i tallet ville ellers kuttet navnet). */
const FAT_RE = /\s*\d+(?:[.,]\d+)?\s*%(?:\s*fett)?/gi;
const PREP_PREFIX = /^(?:finhakket|grovhakket|finsnittet|strimlet|presset|skrelt)\s+/i;

/**
 * Ingredienslinje fra en oppskrift → vare: som parseItemLine, men uten beskrivelser
 * («rødløk, finhakket» → «Rødløk», «2 fedd hvitløk (presset)» → «Hvitløk», «Hurtigris eller annen ris» → «Hurtigris»).
 */
export function parseRecipeLine(line: string): { name: string; quantity: string | null } | null {
  // «varmrøkt 300 g laks» / «liten 1 stykk brokkoli» (tine.no): beskrivelsen står før mengden
  const lead = line.trim().match(LEAD_RE);
  const p = parseItemLine(lead ? lead[2] : line);
  if (!p) return null;
  let name = p.name
    .replace(FAT_RE, " ")
    .replace(/\([^)]*\)/g, " ")
    .split(/\s*[,;:]\s*|\s+eller\s+|\s+\/\s+/i)[0]
    .replace(/\s+/g, " ")
    .trim();
  for (let i = 0; i < 3; i++) name = name.replace(PREP_SUFFIX, "").replace(PREP_PREFIX, "").trim();
  if (!name) name = p.name;
  if (lead && p.quantity && !SIZE_WORDS.test(lead[1])) name = `${lead[1].toLowerCase()} ${name.toLowerCase()}`;
  return { quantity: p.quantity, name: canonicalName(stripBrand(capitalize(name))) };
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
