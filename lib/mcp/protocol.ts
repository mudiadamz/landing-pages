/**
 * The MCP wire protocol, as much of it as a tools-only server needs: JSON-RPC
 * 2.0 with initialize, ping, tools/list and tools/call, answered as plain JSON
 * over Streamable HTTP (no SSE stream — nothing here pushes to the client).
 *
 * Pure: no Next, no Supabase. app/api/mcp/route.ts does auth and wraps each
 * tool call in the account it acts as; this decides what to answer.
 */

export const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

export type JsonSchema = Record<string, unknown>;

export type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

export type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: ToolAnnotations;
  /** Returns any JSON value; throws ToolError for a call it cannot do. */
  run: (args: Record<string, unknown>) => Promise<unknown>;
};

export const READS: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };
export const WRITES: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
export const CREATES: ToolAnnotations = { ...WRITES, idempotentHint: false };
export const DELETES: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
};

/** A call that could not be done, said plainly to the client (isError, not a crash). */
export class ToolError extends Error {}

type RpcId = string | number | null;
export type RpcResponse =
  | { jsonrpc: "2.0"; id: RpcId; result: unknown }
  | { jsonrpc: "2.0"; id: RpcId; error: { code: number; message: string } };

const ok = (id: RpcId, result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });
const fail = (id: RpcId, code: number, message: string): RpcResponse => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
});

export type ServerInfo = { name: string; title: string; version: string; instructions: string };

/**
 * Wraps every tool run — the route uses it to act as the token's account.
 * Defaults to running the tool as is (tests).
 */
export type RunWrapper = <T>(run: () => Promise<T>) => Promise<T>;
const direct: RunWrapper = (run) => run();

function toText(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? "null";
}

async function callTool(tool: Tool, args: Record<string, unknown>, wrap: RunWrapper) {
  try {
    const value = await wrap(() => tool.run(args));
    const content = [{ type: "text", text: toText(value) }];
    // structuredContent must be an object; arrays and strings ride in text only.
    return value && typeof value === "object" && !Array.isArray(value)
      ? { content, structuredContent: value, isError: false }
      : { content, isError: false };
  } catch (e) {
    const known = e instanceof ToolError;
    if (!known) console.error(`[mcp] ${tool.name} failed:`, e);
    const message = e instanceof Error ? e.message : String(e);
    return {
      content: [{ type: "text", text: known ? message : `${tool.name} gagal: ${message}` }],
      isError: true,
    };
  }
}

/** One JSON-RPC message in, its answer out — or null for a notification/response. */
export async function handleMessage(
  msg: unknown,
  server: ServerInfo,
  tools: readonly Tool[],
  wrap: RunWrapper = direct,
): Promise<RpcResponse | null> {
  if (!msg || typeof msg !== "object" || (msg as { jsonrpc?: unknown }).jsonrpc !== "2.0") {
    const id = msg && typeof msg === "object" ? ((msg as { id?: RpcId }).id ?? null) : null;
    return fail(id, -32600, "invalid request");
  }
  const m = msg as { id?: RpcId; method?: unknown; params?: unknown };
  // A notification (no id) or a response to something we never asked: nothing to say.
  if (typeof m.method !== "string" || !("id" in m)) return null;
  const id = m.id ?? null;
  const params = (m.params && typeof m.params === "object" ? m.params : {}) as Record<string, unknown>;

  switch (m.method) {
    case "initialize": {
      const asked = params.protocolVersion;
      const version = (PROTOCOLS as readonly unknown[]).includes(asked) ? asked : PROTOCOLS[0];
      return ok(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: server.name, title: server.title, version: server.version },
        instructions: server.instructions,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: tools.map(({ name, title, description, inputSchema, annotations }) => ({
          name,
          title,
          description,
          inputSchema,
          annotations,
        })),
      });
    case "tools/call": {
      const tool = tools.find((t) => t.name === params.name);
      if (!tool) return fail(id, -32602, `no such tool: ${String(params.name)}`);
      const args = (params.arguments && typeof params.arguments === "object"
        ? params.arguments
        : {}) as Record<string, unknown>;
      return ok(id, await callTool(tool, args, wrap));
    }
    default:
      return fail(id, -32601, `no such method: ${m.method}`);
  }
}

/* ---- argument helpers: tools validate their own input, and say what was wrong ---- */

export function str(args: Record<string, unknown>, name: string, required = true): string {
  const v = args[name];
  const s = v === undefined || v === null ? "" : String(v).trim();
  if (required && !s) throw new ToolError(`${name}: wajib diisi`);
  return s;
}

/** Like str, but undefined when the argument was left out — for partial updates. */
export function optStr(args: Record<string, unknown>, name: string): string | undefined {
  return args[name] === undefined ? undefined : String(args[name] ?? "");
}

export function int(
  args: Record<string, unknown>,
  name: string,
  fallback: number,
  low: number,
  high: number,
): number {
  const v = args[name];
  if (v === undefined || v === null || v === "") return fallback;
  const n = Number(v);
  if (!Number.isInteger(n)) throw new ToolError(`${name}: harus bilangan bulat`);
  return Math.max(low, Math.min(high, n));
}

export function bool(args: Record<string, unknown>, name: string): boolean | undefined {
  const v = args[name];
  if (v === undefined || v === null) return undefined;
  if (typeof v === "boolean") return v;
  if (v === "true") return true;
  if (v === "false") return false;
  throw new ToolError(`${name}: harus true atau false`);
}
