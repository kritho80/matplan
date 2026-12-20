/**
 * Merkenavn som ofte står i ingredienslinjer på norske oppskriftssider
 * («TINE® Meierismør», «Kremfløte fra Q», «Gilde kjøttdeig»). Rettene skal bruke generelle varer,
 * så merket tas bort når en oppskrift leses inn. Familiens faste merke velges i handlelisten.
 * Lengste navn først, så «Synnøve Finden» tas før «Synnøve».
 */
const BRANDS = [
  "TINE", "Q-meieriene", "Q", "Synnøve Finden", "Synnøve", "Rørosmeieriet", "Røros", "Kavli", "Arla",
  "Lurpak", "Philadelphia", "Gilde", "Prior", "Nortura", "Stabburet", "Nora", "Toro", "Idun", "Mills",
  "Freia", "Nidar", "Hatting", "Bama", "Barilla", "Dolmio", "Knorr", "Maggi", "Old El Paso",
  "Santa Maria", "Rema 1000", "Rema", "First Price", "Eldorado", "Coop Xtra", "Coop", "Xtra",
  "Fjordland", "Findus", "Lofoten", "Grilstad", "Leiv Vidar", "Sopps", "Kolonihagen", "Jacobs Utvalgte",
  "Jacobs", "Sætre", "Wasa", "Hellmann's", "Heinz", "Uncle Ben's", "Ben's Original", "Oluf Lorentzen",
  "Black Boy", "Hindu", "Hoff", "Denja", "Unil", "Go' morgen",
].sort((a, b) => b.length - a.length);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\']/g, (c) => (c === "'" ? "['’]" : `\\${c}`));
const ALT = BRANDS.map(esc).join("|");
const PREFIX = new RegExp(String.raw`^(?:${ALT})(?=\s|$)\s*`, "iu");
const SUFFIX = new RegExp(String.raw`\s+(?:fra|fra\s+merket)\s+(?:${ALT})$`, "iu");

/** «TINE® Meierismør» → «Meierismør», «Kremfløte fra Q» → «Kremfløte». Står bare merket igjen, beholdes navnet. */
export function stripBrand(name: string): string {
  let s = name.replace(/[®™©]/g, " ").replace(/\s+/g, " ").trim();
  const original = s;
  s = s.replace(SUFFIX, "").trim();
  for (let i = 0; i < 2; i++) s = s.replace(PREFIX, "").trim();
  if (!s) return original;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Navn i oppskrifter som skal hete som grunnvaren i Matplan (Thomas 2026-12-20: meierismør → Smør),
 * så retten og handlelisten bruker den generelle varen.
 */
const CANONICAL: Record<string, string> = {
  meierismør: "Smør",
  "usaltet meierismør": "Usaltet smør",
  "lett rømme": "Lettrømme",
  "creme fraiche": "Crème fraîche",
  "crème fraiche": "Crème fraîche",
  "lett melk": "Lettmelk",
  "hel melk": "Helmelk",
};

/** «Meierismør» → «Smør». Andre navn returneres uendret. */
export function canonicalName(name: string): string {
  return CANONICAL[name.trim().toLowerCase()] ?? name;
}
