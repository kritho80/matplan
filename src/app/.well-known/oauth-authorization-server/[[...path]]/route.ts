import { CORS } from "@/lib/server/oauth";
import { SUPABASE_URL } from "@/lib/server/mcp";

/** Eldre MCP-klienter ser etter OAuth-metadata på samme vert som MCP-serveren – vi viser Supabase sine. */
export async function GET() {
  const res = await fetch(`${SUPABASE_URL}/.well-known/oauth-authorization-server/auth/v1`, {
    next: { revalidate: 3600 },
  });
  if (!res.ok)
    return Response.json({ error: "OAuth er ikke slått på" }, { status: 404, headers: CORS });
  return Response.json(await res.json(), {
    headers: { ...CORS, "Cache-Control": "public, max-age=3600" },
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
