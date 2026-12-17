import { describe, it, expect } from "vitest";
import { handleMessage, ToolError, READS, int, str, type Tool } from "@/lib/mcp/protocol";
import { sha256Hex, tokenMatches } from "@/lib/mcp/auth";

/**
 * The MCP endpoint can change and delete live storefront content, so the two
 * things that fail silently are pinned here: who gets in (a wrong token must
 * never pass) and what a failed call looks like to the AI (an isError result it
 * can read, not a dropped connection it retries blindly).
 */

const SERVER = { name: "t", title: "T", version: "1", instructions: "hi" };
const echo: Tool = {
  name: "echo",
  title: "Echo",
  description: "",
  inputSchema: { type: "object" },
  annotations: READS,
  run: async (args) => ({ got: args.x ?? null }),
};
const broken: Tool = {
  ...echo,
  name: "broken",
  run: async () => {
    throw new ToolError("slug: tidak ditemukan");
  },
};

describe("handleMessage", () => {
  it("negotiates a protocol version it knows, else its newest", async () => {
    const a = await handleMessage(
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
      SERVER,
      [],
    );
    expect(a).toMatchObject({ result: { protocolVersion: "2025-06-18", serverInfo: { name: "t" } } });
    const b = await handleMessage(
      { jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } },
      SERVER,
      [],
    );
    expect(b).toMatchObject({ result: { protocolVersion: "2025-11-25" } });
  });

  it("lists tools without their run function", async () => {
    const a = (await handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, SERVER, [echo])) as {
      result: { tools: Record<string, unknown>[] };
    };
    expect(a.result.tools[0].name).toBe("echo");
    expect(a.result.tools[0]).not.toHaveProperty("run");
  });

  it("runs a tool inside the wrapper, and returns structured content", async () => {
    const seen: string[] = [];
    const a = await handleMessage(
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { x: 5 } } },
      SERVER,
      [echo],
      async (run) => {
        seen.push("wrapped");
        return run();
      },
    );
    expect(seen).toEqual(["wrapped"]);
    expect(a).toMatchObject({ result: { isError: false, structuredContent: { got: 5 } } });
  });

  it("turns a ToolError into a readable isError result", async () => {
    const a = await handleMessage(
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "broken" } },
      SERVER,
      [broken],
    );
    expect(a).toMatchObject({
      result: { isError: true, content: [{ type: "text", text: "slug: tidak ditemukan" }] },
    });
  });

  it("answers nothing to notifications, and errors on unknowns", async () => {
    expect(await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, SERVER, [])).toBeNull();
    expect(await handleMessage({ jsonrpc: "2.0", id: 5, method: "nope" }, SERVER, [])).toMatchObject({
      error: { code: -32601 },
    });
    expect(
      await handleMessage({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "x" } }, SERVER, []),
    ).toMatchObject({ error: { code: -32602 } });
    expect(await handleMessage({ id: 7 }, SERVER, [])).toMatchObject({ error: { code: -32600 } });
  });
});

describe("argument helpers", () => {
  it("say what is missing or wrong", () => {
    expect(() => str({}, "slug")).toThrow("slug: wajib diisi");
    expect(str({ slug: "  a " }, "slug")).toBe("a");
    expect(int({ n: "500" }, "n", 20, 1, 100)).toBe(100);
    expect(() => int({ n: "1.5" }, "n", 20, 1, 100)).toThrow(ToolError);
  });
});

describe("tokenMatches", () => {
  const token = "x".repeat(20) + "secret-token-value-123";
  const hash = sha256Hex(token);

  it("lets the owner's token in", () => {
    expect(tokenMatches(`Bearer ${token}`, hash)).toBe(true);
    expect(tokenMatches(`bearer   ${token}`, hash.toUpperCase())).toBe(true);
  });

  it("keeps everything else out", () => {
    expect(tokenMatches(null, hash)).toBe(false);
    expect(tokenMatches(token, hash)).toBe(false); // no scheme
    expect(tokenMatches(`Bearer ${token}x`, hash)).toBe(false);
    expect(tokenMatches(`Bearer ${hash}`, hash)).toBe(false); // the hash is not the token
    expect(tokenMatches(`Bearer ${token}`, "")).toBe(false);
    expect(tokenMatches(`Bearer ${token}`, undefined)).toBe(false);
    expect(tokenMatches(`Bearer short`, sha256Hex("short"))).toBe(false); // too short to be ours
  });
});
