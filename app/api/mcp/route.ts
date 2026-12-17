import { NextResponse } from "next/server";
import { handleMessage, type RpcResponse } from "@/lib/mcp/protocol";
import { mcpConfigured, ownerClient, tokenMatches } from "@/lib/mcp/auth";
import { actAs } from "@/lib/supabase/request-identity";
import { MCP_SERVER, MCP_TOOLS } from "@/lib/mcp/tools";

/**
 * POST /api/mcp — the panel as an MCP server, for an AI client (Claude Code,
 * claude.ai connectors). Streamable HTTP, stateless, JSON answers only.
 *
 * Not a second copy of the panel: every tool calls the same lib/actions
 * functions the panel calls, inside `actAs(owner)`, so their gates, RLS and
 * cache invalidation apply unchanged. This route only does transport + auth —
 * the acknowledged exception to docs/architecture.md I4, like the chat stream.
 *
 * Off (503) unless MCP_TOKEN_SHA256 and MCP_USER_EMAIL are set; see lib/mcp/auth.ts.
 */

export const dynamic = "force-dynamic";
// Sign-in on a cold instance plus a slow action (a product with files) needs room.
export const maxDuration = 60;

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function deny(status: number, message: string) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message } },
    {
      status,
      headers: {
        ...HEADERS,
        ...(status === 401 ? { "WWW-Authenticate": 'Bearer realm="mcp"' } : {}),
      },
    },
  );
}

export async function POST(req: Request) {
  if (!mcpConfigured()) return deny(503, "MCP is not configured on this deployment.");
  if (!tokenMatches(req.headers.get("authorization"))) return deny(401, "Unauthorized.");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } },
      { status: 400, headers: HEADERS },
    );
  }

  // Signed in lazily: initialize and tools/list never touch the database.
  const wrap = async <T,>(run: () => Promise<T>): Promise<T> =>
    actAs({ client: await ownerClient() }, run);

  const messages = Array.isArray(body) ? body : [body];
  const answers: RpcResponse[] = [];
  for (const msg of messages) {
    const answer = await handleMessage(msg, MCP_SERVER, MCP_TOOLS, wrap);
    if (answer) answers.push(answer);
  }

  // Only notifications in: nothing to answer.
  if (!answers.length) return new NextResponse(null, { status: 202, headers: HEADERS });
  return NextResponse.json(Array.isArray(body) ? answers : answers[0], { headers: HEADERS });
}

/** No server-initiated stream: tools only answer what they are asked. */
export async function GET() {
  return new NextResponse(null, { status: 405, headers: { ...HEADERS, Allow: "POST" } });
}

export async function DELETE() {
  return new NextResponse(null, { status: 405, headers: { ...HEADERS, Allow: "POST" } });
}
