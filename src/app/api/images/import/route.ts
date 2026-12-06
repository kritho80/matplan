import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp" };
const UA = "Mozilla/5.0 (compatible; Matplan/1.0; +https://matplan-orpin-eta.vercel.app)";

/**
 * Henter et bilde fra en lenke og lagrer det i bucketen dish-images under familiens mappe.
 * Lenken kan være selve bildet eller en oppskriftsside (da brukes og:image / schema.org-bildet).
 * Opplastingen gjøres som den innloggede brukeren, så Storage-reglene (RLS) gjelder.
 */
export async function POST(request: NextRequest) {
  const { url, familyId } = (await request.json().catch(() => ({}))) as { url?: string; familyId?: string };
  if (!url || !familyId) return fail("Mangler lenke.", 400);

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Ikke innlogget", 401);

  let target = safeUrl(url);
  if (!target) return fail("Lenken ser ikke riktig ut.", 400);

  try {
    let res = await get(target);
    let type = contentType(res);
    if (type.includes("text/html")) {
      const html = (await res.text()).slice(0, 2_000_000);
      const found = findImageInHtml(html, target);
      target = found ? safeUrl(found) : null;
      if (!target) return fail("Fant ikke noe bilde på siden. Lim inn adressen til selve bildet i stedet.", 422);
      res = await get(target);
      type = contentType(res);
    }
    const ext = TYPES[type];
    if (!ext) return fail("Bildet har et format vi ikke støtter (bruk JPG, PNG eller WebP).", 415);
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return fail("Bildet er for stort (maks 5 MB).", 413);

    const path = `${familyId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from("dish-images")
      .upload(path, buf, { contentType: type === "image/jpg" ? "image/jpeg" : type, cacheControl: "31536000" });
    if (error) return fail(`Kunne ikke lagre bildet: ${error.message}`, 400);
    return NextResponse.json({ url: supabase.storage.from("dish-images").getPublicUrl(path).data.publicUrl });
  } catch (e) {
    console.error("[bildeimport]", e);
    return fail("Klarte ikke å hente bildet fra lenken.", 502);
  }
}

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function contentType(res: Response) {
  return (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
}

async function get(u: URL) {
  const res = await fetch(u, {
    headers: { "User-Agent": UA, Accept: "text/html,image/avif,image/webp,image/*,*/*;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fra ${u.host}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > 10 * MAX_BYTES) throw new Error("For stor respons");
  return res;
}

/** Bare vanlige nettadresser – ikke lokale eller interne adresser. */
function safeUrl(raw: string, base?: URL): URL | null {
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

function findImageInHtml(html: string, page: URL): string | null {
  const meta = (attr: string, name: string) => {
    const re = new RegExp(`<meta[^>]+${attr}=["']${name}["'][^>]*>`, "i");
    const tag = html.match(re)?.[0];
    return tag?.match(/content=["']([^"']+)["']/i)?.[1] ?? null;
  };
  const candidates = [
    meta("property", "og:image:secure_url"),
    meta("property", "og:image"),
    meta("name", "og:image"),
    meta("name", "twitter:image"),
    meta("property", "twitter:image"),
    jsonLdImage(html),
  ];
  for (const c of candidates) {
    if (!c) continue;
    const u = safeUrl(decodeEntities(c), page);
    if (u) return u.toString();
  }
  return null;
}

/** Bildet fra schema.org/Recipe i JSON-LD, som de fleste oppskriftssider har. */
function jsonLdImage(html: string): string | null {
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  for (const b of blocks) {
    try {
      const json = JSON.parse(b.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, ""));
      const img = pickImage(json);
      if (img) return img;
    } catch {
      // ignorer ugyldig JSON
    }
  }
  return null;
}

function pickImage(node: unknown): string | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    const isRecipe = (n: unknown) => JSON.stringify((n as { "@type"?: unknown })?.["@type"] ?? "").includes("Recipe");
    for (const n of [...node.filter(isRecipe), ...node.filter((n) => !isRecipe(n))]) {
      const r = pickImage(n);
      if (r) return r;
    }
    return null;
  }
  if (typeof node !== "object") return null;
  const o = node as Record<string, unknown>;
  if (o["@graph"]) return pickImage(o["@graph"]);
  const img = o.image;
  if (typeof img === "string") return img;
  if (Array.isArray(img)) return typeof img[0] === "string" ? img[0] : ((img[0] as { url?: string })?.url ?? null);
  if (img && typeof img === "object") return (img as { url?: string }).url ?? null;
  return null;
}

function decodeEntities(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&#47;/g, "/").replace(/&quot;/g, '"');
}
