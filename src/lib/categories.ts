/**
 * Butikkategorier i den rekkefølgen man typisk går gjennom en norsk dagligvarebutikk.
 * Bransjen (Tradesolution/EPD) har en egen detaljert varegruppeinndeling, men den er laget for
 * leverandører og kjeder. Denne listen er forenklet for handling i butikk.
 */
export const STORE_CATEGORIES = [
  { id: "frukt", label: "Frukt og grønt", emoji: "🥦" },
  { id: "brod", label: "Brød og bakevarer", emoji: "🍞" },
  { id: "kjott", label: "Kjøtt og kylling", emoji: "🥩" },
  { id: "fisk", label: "Fisk og sjømat", emoji: "🐟" },
  { id: "palegg", label: "Pålegg", emoji: "🥓" },
  { id: "meieri", label: "Meieri og egg", emoji: "🥛" },
  { id: "ost", label: "Ost", emoji: "🧀" },
  { id: "middag", label: "Ferdigretter og pizza", emoji: "🍕" },
  { id: "torr", label: "Pasta, ris og hermetikk", emoji: "🥫" },
  { id: "krydder", label: "Krydder, sauser og olje", emoji: "🧂" },
  { id: "bake", label: "Bakevarer og frokost", emoji: "🥣" },
  { id: "frys", label: "Frysevarer", emoji: "🧊" },
  { id: "snacks", label: "Snacks og godteri", emoji: "🍫" },
  { id: "drikke", label: "Drikke", emoji: "🥤" },
  { id: "baby", label: "Baby og barn", emoji: "🍼" },
  { id: "hus", label: "Husholdning og hygiene", emoji: "🧻" },
  { id: "annet", label: "Annet", emoji: "🛒" },
] as const;

export type StoreCategoryId = (typeof STORE_CATEGORIES)[number]["id"];

export const CATEGORY_BY_ID = Object.fromEntries(STORE_CATEGORIES.map((c) => [c.id, c])) as Record<
  StoreCategoryId,
  (typeof STORE_CATEGORIES)[number]
>;

export function isCategoryId(x: string | null | undefined): x is StoreCategoryId {
  return !!x && x in CATEGORY_BY_ID;
}

export function categoryOrder(id: StoreCategoryId) {
  return STORE_CATEGORIES.findIndex((c) => c.id === id);
}

// Stikkord (begynnelsen av ord) per kategori. Første treff i denne rekkefølgen vinner,
// så mer spesifikke kategorier (ferdigretter, frys, ost) står før de generelle.
const KEYWORDS: [StoreCategoryId, string[]][] = [
  ["baby", ["bleie", "babymat", "grøt til baby", "morsmelk", "smokk", "våtserviett"]],
  [
    "hus",
    ["toalettpapir", "dopapir", "tørkerull", "kjøkkenrull", "oppvask", "zalo", "vaskemiddel", "tøyvask", "såpe", "sjampo", "shampoo", "tannkrem", "tannbørste", "deodorant", "bakepapir", "folie", "plastfolie", "søppelpose", "fryseposer", "batteri", "lyspære", "servietter", "oppvaskmaskin"],
  ],
  ["middag", ["lasagne", "pizza", "grandiosa", "ferdigrett", "suppe i pose", "toro", "fiskeboller", "pai", "wok", "taco middag", "fiskegrateng", "kjøttkaker i saus"]],
  ["frys", ["frossen", "frosne", "fryst", "is ", "iskrem", "pommes frites", "frites", "fiskepinner", "erter frosne", "wokgrønnsaker", "frosne bær"]],
  ["ost", ["ost", "norvegia", "jarlsberg", "brunost", "gulost", "mozzarella", "parmesan", "feta", "cheddar", "philadelphia", "kremost", "smøreost", "cottage cheese", "ricotta", "halloumi", "revet ost"]],
  [
    "meieri",
    ["melk", "lettmelk", "helmelk", "fløte", "matfløte", "kremfløte", "rømme", "lettrømme", "crème fraîche", "creme fraiche", "yoghurt", "skyr", "kesam", "smør", "bremykt", "margarin", "egg", "kulturmelk", "kefir", "havremelk", "sjokolademelk", "biola"],
  ],
  [
    "palegg",
    ["skinke", "salami", "servelat", "leverpostei", "kaviar", "makrell i tomat", "syltetøy", "nugatti", "peanøttsmør", "pålegg", "kalkunpålegg", "spekepølse", "hamburgerrygg", "honning"],
  ],
  [
    "kjott",
    ["pinnekjøtt", "vossakorv", "kjøttdeig", "karbonadedeig", "kylling", "kyllingfilet", "kyllinglår", "svin", "storfe", "biff", "entrecôte", "entrecote", "indrefilet", "koteletter", "nakkekoteletter", "bacon", "pølse", "pølser", "grillpølse", "wienerpølse", "kjøttboller", "kjøttkaker", "medisterkaker", "karbonader", "hamburger", "lam", "får", "ribbe", "svinekjøtt", "kalkun", "and", "vilt", "kjøtt", "pulled pork", "kebab"],
  ],
  ["fisk", ["laks", "torsk", "sei", "fisk", "reker", "scampi", "tunfisk", "ørret", "makrell", "sild", "krabbe", "blåskjell", "fiskekaker", "fiskepudding", "lutefisk", "klippfisk", "hyse"]],
  ["torr", ["pasta", "spaghetti", "makaroni", "penne", "fusilli", "tagliatelle", "lasagneplater", "nudler", "ris", "jasminris", "basmatiris", "couscous", "bulgur", "quinoa", "hermetiske", "hakkede tomater", "tomatpuré", "kokosmelk", "bønner", "kikerter", "linser", "mais på boks", "tacoskjell", "tacoskjell", "buljong", "kraft"]],
  [
    "frukt",
    ["eple", "epler", "banan", "pære", "appelsin", "klementin", "sitron", "lime", "druer", "jordbær", "bringebær", "blåbær", "melon", "vannmelon", "avokado", "avocado", "cherrytomat", "jalapeño", "brekkbønne", "mango", "ananas", "kiwi", "tomat", "agurk", "paprika", "løk", "rødløk", "vårløk", "purre", "hvitløk", "gulrot", "gulrøtter", "potet", "poteter", "søtpotet", "brokkoli", "blomkål", "kål", "spisskål", "rosenkål", "salat", "isberg", "ruccola", "spinat", "sopp", "champignon", "squash", "aubergine", "mais", "sukkererter", "bønnespirer", "ingefær", "chili", "persille", "koriander", "basilikum", "dill", "gressløk", "selleri", "rødbeter", "kålrot", "pastinakk", "grønnsaker", "frukt"],
  ],
  ["brod", ["brød", "loff", "rundstykker", "baguette", "ciabatta", "lomper", "lefse", "tortilla", "wraps", "pitabrød", "naanbrød", "hamburgerbrød", "pølsebrød", "knekkebrød", "flatbrød", "rugbrød", "croissant", "boller", "kanelboller", "polarbrød"]],
  [
    "krydder",
    ["salt", "pepper", "krydder", "tacokrydder", "paprikapulver", "karri", "kanel", "oregano", "timian", "olje", "olivenolje", "rapsolje", "eddik", "soyasaus", "ketchup", "sennep", "majones", "remulade", "salsa", "tacosaus", "pesto", "sriracha", "worcestershire", "dressing", "saus", "sukker", "honning", "sirup"],
  ],
  ["bake", ["mel", "hvetemel", "sammalt", "gjær", "bakepulver", "natron", "kakao", "havregryn", "müsli", "musli", "frokostblanding", "cornflakes", "granola", "vaniljesukker", "sjokoladebiter", "pannekakemix", "vafler", "vaffelmix"]],
  ["snacks", ["chips", "potetgull", "nøtter", "peanøtter", "popcorn", "sjokolade", "godteri", "smågodt", "kjeks", "salt stenger", "dip", "tacochips", "nachos", "pastiller", "tyggegummi"]],
  ["drikke", ["brus", "cola", "pepsi", "solo", "farris", "mineralvann", "vann", "juice", "appelsinjuice", "eplejuice", "saft", "kaffe", "te", "øl", "cider", "energidrikk", "smoothie", "sportsdrikk"]],
];

/** Kassalapp/Open Food Facts bruker egne kategorinavn. Vi mapper med de samme stikkordene. */
export function guessCategory(name: string, productCategory?: string | null): StoreCategoryId {
  if (isCategoryId(productCategory)) return productCategory;
  const hay = ` ${[productCategory, name].filter(Boolean).join(" ").toLowerCase()} `;
  for (const [cat, words] of KEYWORDS) {
    for (const w of words) {
      const i = hay.indexOf(w.toLowerCase());
      // Ordet må starte etter mellomrom/tegnsetting, så «and» ikke treffer «brand».
      if (i > 0 && /[\s,.(/-]/.test(hay[i - 1])) return cat;
    }
  }
  return "annet";
}
