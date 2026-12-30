import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMatplanServer, verifyToken } from "@/lib/server/mcp";
import { CORS, origin, resourceMetadataUrl } from "@/lib/server/oauth";

/**
 * MCP-server for familiens egen Claude (Claude → Innstillinger → Connectors → legg til egen connector).
 * Uten tilstand: hver forespørsel får sin egen server, med brukerens OAuth-token mot Supabase.
 */
export const maxDuration = 60;

function unauthorized(req: Request, error = "invalid_token") {
  return Response.json(
    { error, error_description: "Logg inn i Matplan for å koble til." },
    {
      status: 401,
      headers: {
        ...CORS,
        "WWW-Authenticate": `Bearer error="${error}", resource_metadata="${resourceMetadataUrl(req)}"`,
      },
    },
  );
}

async function handle(req: Request) {
  const auth = req.headers.get("authorization");
  const token = auth?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return unauthorized(req, "invalid_request");
  const session = await verifyToken(token);
  if (!session) return unauthorized(req);

  const server = createMatplanServer(session.db, session.user, origin(req));
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const res = await transport.handleRequest(req, {
    authInfo: { token, clientId: "", scopes: [], extra: { userId: session.user.id } },
  });
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
