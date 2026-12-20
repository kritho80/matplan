import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Oda MCP (https://oda.com/mcp) som klient: hver bruker kobler sin egen Oda-konto med OAuth,
 * og «Send til Oda» legger handlelisten i handlekurven deres. Betaling skjer på oda.com.
 *
 * Oda-vilkårene for MCP-utviklere: tokenene ligger bare på serveren (kryptert), vi lagrer ikke
 * katalog eller priser, og tilkoblingen slettes når brukeren kobler fra.
 */

export const ODA_MCP_URL = process.env.ODA_MCP_URL || "https://oda.com/mcp";
const VERIFIER_COOKIE = "oda_pkce";
const STATE_COOKIE = "oda_state";

export function odaEnabled() {
  return !!process.env.ODA_TOKEN_KEY && process.env.NEXT_PUBLIC_ODA !== "false";
}

export function odaRedirectUrl(origin: string) {
  return `${origin}/api/oda/callback`;
}

// ---- kryptering av tokens (AES-256-GCM) ----

function key() {
  const secret = process.env.ODA_TOKEN_KEY;
  if (!secret) throw new Error("ODA_TOKEN_KEY mangler");
  return createHash("sha256").update(secret).digest();
}

function encrypt(text: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}

function decrypt(payload: string) {
  const [v, iv, tag, data] = payload.split(".");
  if (v !== "v1") throw new Error("Ukjent format");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

// ---- OAuth-klient for SDK-et, lagret i Supabase og kapsler ----

export class OdaAuthProvider implements OAuthClientProvider {
  authorizationUrl: URL | null = null;

  constructor(
    private supabase: SupabaseClient,
    private userId: string,
    private origin: string,
  ) {}

  get redirectUrl() {
    return odaRedirectUrl(this.origin);
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "Matplan",
      client_uri: this.origin,
      redirect_uris: [this.redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }

  async state() {
    const state = randomBytes(16).toString("base64url");
    (await cookies()).set(STATE_COOKIE, state, cookieOpts());
    return state;
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    // Klient registrert manuelt hos Oda (valgfritt)
    if (process.env.ODA_CLIENT_ID)
      return {
        client_id: process.env.ODA_CLIENT_ID,
        ...(process.env.ODA_CLIENT_SECRET ? { client_secret: process.env.ODA_CLIENT_SECRET } : {}),
      };
    const { data } = await this.supabase.from("oda_oauth_client").select("redirect_uri, info").maybeSingle();
    if (!data || data.redirect_uri !== this.redirectUrl) return undefined;
    return data.info as OAuthClientInformationMixed;
  }

  async saveClientInformation(info: OAuthClientInformationMixed) {
    // Bare én rad: finnes den fra før (annen adresse), beholdes den.
    await this.supabase
      .from("oda_oauth_client")
      .insert({ id: true, redirect_uri: this.redirectUrl, info });
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    const { data } = await this.supabase
      .from("oda_connections")
      .select("tokens")
      .eq("user_id", this.userId)
      .maybeSingle();
    if (!data) return undefined;
    try {
      return JSON.parse(decrypt(data.tokens)) as OAuthTokens;
    } catch {
      return undefined;
    }
  }

  async saveTokens(tokens: OAuthTokens) {
    const expires_at = tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000).toISOString() : null;
    const { error } = await this.supabase.from("oda_connections").upsert({
      user_id: this.userId,
      tokens: encrypt(JSON.stringify(tokens)),
      expires_at,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
  }

  redirectToAuthorization(url: URL) {
    this.authorizationUrl = url;
  }

  async saveCodeVerifier(verifier: string) {
    (await cookies()).set(VERIFIER_COOKIE, verifier, cookieOpts());
  }

  async codeVerifier() {
    const v = (await cookies()).get(VERIFIER_COOKIE)?.value;
    if (!v) throw new Error("Innloggingen hos Oda tok for lang tid. Prøv igjen.");
    return v;
  }

  async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery") {
    if (scope === "all" || scope === "tokens") await disconnectOda(this.supabase, this.userId);
  }
}

function cookieOpts() {
  return { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/oda", maxAge: 600 };
}

export async function checkState(state: string | null) {
  const store = await cookies();
  const expected = store.get(STATE_COOKIE)?.value;
  return !!state && !!expected && state === expected;
}

export async function clearPkceCookies() {
  const store = await cookies();
  store.delete({ name: VERIFIER_COOKIE, path: "/api/oda" });
  store.delete({ name: STATE_COOKIE, path: "/api/oda" });
}

export async function disconnectOda(supabase: SupabaseClient, userId: string) {
  await supabase.from("oda_connections").delete().eq("user_id", userId);
}

export async function isConnected(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from("oda_connections").select("user_id").eq("user_id", userId).maybeSingle();
  return !!data;
}

// ---- verktøy i Oda MCP ----

export async function connectOda(provider: OdaAuthProvider) {
  const client = new Client({ name: "matplan", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(ODA_MCP_URL), { authProvider: provider });
  await client.connect(transport);
  return client;
}

type CallResult = { structuredContent?: unknown; content?: unknown; isError?: boolean };

/** Svaret fra et verktøy som objekt (structuredContent, ellers JSON i tekstinnholdet). */
function payload(res: CallResult): unknown {
  if (res.structuredContent) return res.structuredContent;
  const parts = Array.isArray(res.content) ? res.content : [];
  for (const p of parts as { type?: string; text?: string }[]) {
    if (p.type === "text" && p.text) {
      try {
        return JSON.parse(p.text);
      } catch {
        /* ikke JSON */
      }
    }
  }
  return null;
}

function errorText(res: CallResult) {
  const parts = Array.isArray(res.content) ? res.content : [];
  return (parts as { text?: string }[]).map((p) => p.text).filter(Boolean).join(" ") || "Oda svarte med en feil";
}

export type OdaProduct = {
  id: number;
  name: string;
  brand?: string | null;
  price?: string | null;
  url?: string | null;
  thumbnail_url?: string | null;
  availability?: { is_available?: boolean } | null;
  previously_bought?: boolean | null;
};

/** Søk etter mange varer (Oda tar inntil 10 søk per kall). */
export async function searchProducts(client: Client, queries: string[]) {
  const out = new Map<string, OdaProduct[]>();
  for (let i = 0; i < queries.length; i += 10) {
    const chunk = queries.slice(i, i + 10);
    const res = (await client.callTool({
      name: "product_search",
      arguments: { queries: chunk, size: 5, intent: "Finne varer fra handlelisten i Matplan" },
    })) as CallResult;
    if (res.isError) throw new Error(errorText(res));
    const data = payload(res) as { result?: { query: string; products?: OdaProduct[] }[] } | null;
    for (const r of data?.result ?? []) out.set(r.query, r.products ?? []);
  }
  return out;
}

/** Beste treff: tilgjengelig, helst noe familien har kjøpt før blant de øverste. */
export function pickProduct(products: OdaProduct[]) {
  const available = products.filter((p) => p.availability?.is_available !== false);
  if (!available.length) return null;
  return available.slice(0, 3).find((p) => p.previously_bought) ?? available[0];
}

export async function addToCart(client: Client, lines: { productId: number; quantity: number }[]) {
  const res = (await client.callTool({
    name: "manipulate_cart",
    arguments: {
      operations: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
      intent: "Legge handlelisten fra Matplan i handlekurven",
    },
  })) as CallResult;
  if (res.isError) throw new Error(errorText(res));
  const data = payload(res) as { url?: string; cart?: { url?: string } } | null;
  return { url: data?.url ?? data?.cart?.url ?? "https://oda.com/no/cart/" };
}
