import "server-only";

import { SUPABASE_URL } from "@/lib/server/mcp";

/** Supabase Auth er OAuth-tjeneren (issuer). */
export const AUTH_ISSUER = `${SUPABASE_URL}/auth/v1`;

export function origin(req: Request) {
  return new URL(req.url).origin;
}

export function resourceMetadataUrl(req: Request) {
  return `${origin(req)}/.well-known/oauth-protected-resource/api/mcp`;
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};
