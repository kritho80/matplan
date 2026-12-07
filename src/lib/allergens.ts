/**
 * De 14 allergenene som må merkes i EU og Norge, med ord som ofte betyr at allergenet er med i en rett.
 * Brukes til avkrysning på familiemedlemmer og til å luke ut retter i forslagene.
 * Dette er en hjelp, ikke en garanti – varedeklarasjonen må alltid sjekkes.
 */
export const ALLERGEN_LIST = [
  { id: "gluten", label: "Gluten", words: ["gluten", "hvete", "hvetemel", "mel", "rug", "bygg", "havre", "spelt", "pasta", "spaghetti", "makaroni", "lasagne", "nudler", "brød", "tortilla", "lompe", "pita", "couscous", "bulgur", "paneri", "rasp"] },
  { id: "skalldyr", label: "Skalldyr", words: ["skalldyr", "reke", "scampi", "krabbe", "hummer", "kreps", "sjøkreps", "languster"] },
  { id: "egg", label: "Egg", words: ["egg", "eggeplomme", "eggehvite", "majones", "aioli", "eggnudler", "eggenudler"] },
  { id: "fisk", label: "Fisk", words: ["fisk", "laks", "torsk", "sei", "hyse", "makrell", "tunfisk", "ørret", "sild", "ansjos", "fiskesaus", "fiskekake", "fiskeboller", "fiskepinner", "kveite", "steinbit", "lyr"] },
  { id: "peanøtter", label: "Peanøtter", words: ["peanøtt", "peanøtter", "peanøttsmør", "jordnøtt", "satay"] },
  { id: "soya", label: "Soya", words: ["soya", "soyasaus", "soyabønner", "tofu", "edamame", "miso", "tempeh", "teriyaki"] },
  { id: "melk", label: "Melk", words: ["melk", "fløte", "matfløte", "kremfløte", "rømme", "crème fraîche", "creme fraiche", "smør", "ost", "parmesan", "mozzarella", "fetaost", "feta", "cheddar", "yoghurt", "kesam", "cottage cheese", "kulturmelk", "lettmelk", "helmelk", "skummet", "ricotta", "mascarpone", "halloumi", "brunost"] },
  { id: "nøtter", label: "Nøtter", words: ["nøtt", "nøtter", "mandel", "mandler", "hasselnøtt", "valnøtt", "cashew", "pistasj", "pekan", "paranøtt", "macadamia", "pesto"] },
  { id: "selleri", label: "Selleri", words: ["selleri", "stangselleri", "sellerirot", "sellerisalt"] },
  { id: "sennep", label: "Sennep", words: ["sennep", "dijon", "sennepsfrø"] },
  { id: "sesam", label: "Sesam", words: ["sesam", "sesamfrø", "sesamolje", "tahini", "hummus"] },
  { id: "sulfitt", label: "Sulfitt", words: ["sulfitt", "svoveldioksid", "hvitvin", "rødvin", "vin", "tørket frukt", "rosiner"] },
  { id: "lupin", label: "Lupin", words: ["lupin", "lupinmel"] },
  { id: "bløtdyr", label: "Bløtdyr", words: ["bløtdyr", "skjell", "blåskjell", "kamskjell", "østers", "blekksprut", "akkar", "snegl"] },
] as const;

export type AllergenId = (typeof ALLERGEN_LIST)[number]["id"];

const norm = (s: string) => s.trim().toLowerCase();

/** Ord i fritekst som betyr samme allergen som en avkrysning («sesamfrø» → sesam, «nøtt» → nøtter). */
const SYNONYMS: Record<string, AllergenId> = {
  nøtt: "nøtter",
  peanøtt: "peanøtter",
  sesamfrø: "sesam",
  skalldyrallergi: "skalldyr",
  fiskeallergi: "fisk",
  melkeallergi: "melk",
  melkeprotein: "melk",
  eggallergi: "egg",
  cøliaki: "gluten",
  hvete: "gluten",
  reker: "skalldyr",
  skjell: "bløtdyr",
};

/** Hvilket av de 14 allergenene en oppføring betyr, hvis noe. */
export function allergenOf(entry: string): AllergenId | null {
  const e = norm(entry);
  const hit = ALLERGEN_LIST.find((a) => a.id === e);
  if (hit) return hit.id;
  return SYNONYMS[e] ?? null;
}

/** Er oppføringen nøyaktig en avkrysning (vises da bare som avkrysset, ikke i fritekst)? */
export function isCheckboxEntry(entry: string) {
  return ALLERGEN_LIST.some((a) => a.id === norm(entry));
}

/** Ord å se etter i en rett for en allergi-oppføring: hele ordlisten for de 14, ellers selve ordet. */
export function allergyWords(entry: string): string[] {
  const id = allergenOf(entry);
  const own = norm(entry);
  if (!id) return [own];
  const a = ALLERGEN_LIST.find((x) => x.id === id)!;
  return [...new Set([own, ...a.words])];
}

export const ALLERGY_DISCLAIMER =
  "Allergiene brukes til å finne retter dere mest sannsynlig kan spise. Matplan kan ikke garantere at en rett er trygg – sjekk alltid ingredienser og varedeklarasjon selv.";
