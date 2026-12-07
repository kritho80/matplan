import { AUTH_ISSUER, CORS, origin } from "@/lib/server/oauth";

/** RFC 9728: forteller MCP-klienter (Claude) hvor de logger inn for å bruke /api/mcp. */
export function GET(req: Request) {
  return Response.json(
    {
      resource: `${origin(req)}/api/mcp`,
      authorization_servers: [AUTH_ISSUER],
      bearer_methods_supported: ["header"],
      resource_name: "Matplan",
      resource_documentation: `${origin(req)}/familie`,
    },
    { headers: { ...CORS, "Cache-Control": "public, max-age=3600" } },
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
