import "server-only";

/** Leser en oppskrift fra en nettside via schema.org/Recipe (JSON-LD), som de fleste oppskriftssider har. */

const UA =
  "Mozilla/5.0 (compatible; Matplan/1.0; +https://matplan-orpin-eta.vercel.app)";
const MAX_HTML = 3_000_000;

export type ImportedRecipe = {
  name: string;
  url: string;
  servings: number | null;
  image: string | null;
  minutes: number | null;
  ingredients: string[];
  source: string;
};

/** Bare vanlige nettadresser – ikke lokale eller interne adresser. */
export function safeUrl(raw: string, base?: URL): URL | null {
  try {
    const u = new URL(raw.trim(), base);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h.endsWith(".local") ||
      h.endsWith(".internal") ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h.startsWith("[") ||
      !h.includes(".")
    )
      return null;
    return u;
  } catch {
    return null;
  }
}

async function fetchHtml(raw: string): Promise<{ html: string; url: URL } | { error: string; status: number }> {
  const url = safeUrl(raw);
  if (!url) return { error: "Lenken ser ikke riktig ut.", status: 400 };
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { error: "Fikk ikke kontakt med siden.", status: 502 };
  }
  if (!res.ok) return { error: `Siden svarte ${res.status}.`, status: 502 };
  const html = (await res.text()).slice(0, MAX_HTML);
  return { html, url: safeUrl(res.url) ?? url };
}

export async function fetchRecipe(
  raw: string,
): Promise<ImportedRecipe | { error: string; status: number }> {
  const page = await fetchHtml(raw);
  if ("error" in page) return page;
  return parseRecipeHtml(page.html, page.url);
}

export type RecipePreview = {
  title: string | null;
  url: string;
  image: string | null;
  minutes: number | null;
  servings: number | null;
  source: string;
  ingredients: string[];
};

/** Tittel, bilde og tid til et forslagskort: fra schema.org/Recipe om den finnes, ellers OpenGraph. */
export async function fetchPreview(raw: string): Promise<RecipePreview | { error: string; status: number }> {
  const page = await fetchHtml(raw);
  if ("error" in page) return page;
  const r = parseRecipeHtml(page.html, page.url);
  const siteName = meta(page.html, "og:site_name");
  const source = siteName ?? page.url.hostname.replace(/^www\./, "");
  if (!("error" in r)) return { ...r, title: r.name, source };
  const img = meta(page.html, "og:image");
  return {
    title: meta(page.html, "og:title"),
    url: page.url.toString(),
    image: img ? (safeUrl(img, page.url)?.toString() ?? null) : null,
    minutes: null,
    servings: null,
    source,
    ingredients: [],
  };
}

function meta(html: string, prop: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const p = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (p?.toLowerCase() !== prop) continue;
    const c = tag.match(/content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i);
    const v = clean(c?.[1] ?? c?.[2] ?? "");
    if (v) return v;
  }
  return null;
}

export function parseRecipeHtml(
  html: string,
  finalUrl: URL,
): ImportedRecipe | { error: string; status: number } {
  const recipe = findRecipe(html);
  if (!recipe)
    return {
      error:
        "Fant ingen oppskrift på siden. Siden må ha oppskriften merket med schema.org (de fleste store oppskriftssider har det).",
      status: 422,
    };

  const name = clean(str(recipe.name) ?? "");
  const ingredients = arr(recipe.recipeIngredient ?? recipe.ingredients)
    .map((i) => clean(str(i) ?? ""))
    .filter(Boolean);
  if (!name || !ingredients.length)
    return {
      error: "Oppskriften mangler navn eller ingredienser.",
      status: 422,
    };
  const image = pickImage(recipe.image);
  return {
    name,
    url: finalUrl.toString(),
    servings: servingsOf(recipe.recipeYield),
    image: image ? (safeUrl(image, finalUrl)?.toString() ?? null) : null,
    minutes: minutesOf(str(recipe.totalTime) ?? str(recipe.cookTime)),
    ingredients,
    source: finalUrl.hostname.replace(/^www\./, ""),
  };
}

type Node = Record<string, unknown>;

function findRecipe(html: string): Node | null {
  const blocks =
    html.match(
      /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
    ) ?? [];
  for (const b of blocks) {
    try {
      const json = JSON.parse(
        b
          .replace(/^<script[^>]*>/i, "")
          .replace(/<\/script>$/i, "")
          .trim(),
      );
      const r = walk(json);
      if (r) return r;
    } catch {
      // ugyldig JSON – prøv neste blokk
    }
  }
  return null;
}

function isRecipe(n: Node) {
  const t = n["@type"];
  return t === "Recipe" || (Array.isArray(t) && t.includes("Recipe"));
}

function walk(node: unknown): Node | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = walk(n);
      if (r) return r;
    }
    return null;
  }
  const o = node as Node;
  if (isRecipe(o)) return o;
  if (o["@graph"]) return walk(o["@graph"]);
  if (o.mainEntity) return walk(o.mainEntity);
  return null;
}

function str(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return str(v[0]);
  if (v && typeof v === "object" && "text" in v) return str((v as Node).text);
  return null;
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : v ? [v] : [];
}

function pickImage(img: unknown): string | null {
  if (typeof img === "string") return img;
  if (Array.isArray(img)) return pickImage(img[0]);
  if (img && typeof img === "object")
    return str((img as Node).url) ?? str((img as Node).contentUrl);
  return null;
}

function servingsOf(v: unknown): number | null {
  for (const s of arr(v)) {
    const m = String(s).match(/\d+/);
    if (m) {
      const n = Number(m[0]);
      if (n >= 1 && n <= 50) return n;
    }
  }
  return null;
}

/** ISO 8601-varighet (PT1H30M) til minutter */
function minutesOf(v: string | null): number | null {
  const m = v?.match(/^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const total = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  return total || null;
}

function clean(s: string) {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}
