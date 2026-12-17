import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";

/**
 * The proxy's 404 guard. A miss here is silent in the worst way: a page that
 * shows "not found" under a 200 looks right in a browser and wrong only to a
 * crawler. These pin which paths it answers and that it fails open.
 */

type Rows = Record<string, unknown[]>;
let rows: Rows = {};
let calls: string[] = [];

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    const table = /\/rest\/v1\/(\w+)\?/.exec(url)?.[1] ?? "";
    if (table === "fail") return new Response("", { status: 500 });
    const key = Object.keys(rows).find((k) => table === k.split("|")[0] && url.includes(k.split("|")[1] ?? ""));
    return new Response(JSON.stringify(key ? rows[key] : []), { status: 200 });
  });
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function guard() {
  vi.resetModules();
  return (await import("@/lib/missing-record")).isMissingRecord;
}

describe("isMissingRecord", () => {
  it("404s a blog post that is not published on this host", async () => {
    rows = { "lp_sites|host=eq.shop.test": [{ id: "s1" }], "lp_posts|slug=eq.real": [{ id: "p1" }] };
    calls = [];
    const isMissing = await guard();
    expect(await isMissing("/blog/nope", "shop.test")).toBe(true);
    expect(await isMissing("/blog/real", "shop.test")).toBe(false);
    // Asked about published posts of that site only.
    expect(calls.some((c) => c.includes("lp_posts") && c.includes("site_id=eq.s1") && c.includes("published=eq.true"))).toBe(true);
  });

  it("still guards editorial pages the same way", async () => {
    rows = { "lp_sites|host=eq.shop.test": [{ id: "s1" }] };
    const isMissing = await guard();
    expect(await isMissing("/p/nope", "shop.test")).toBe(true);
  });

  it("rejects slugs that cannot exist without asking", async () => {
    calls = [];
    const isMissing = await guard();
    expect(await isMissing("/blog/Bad%20Slug!", "shop.test")).toBe(true);
    expect(calls).toEqual([]);
  });

  it("leaves unknown hosts, the blog index and other routes to the page", async () => {
    rows = {};
    const isMissing = await guard();
    expect(await isMissing("/blog/anything", "unknown.test")).toBe(false);
    expect(await isMissing("/blog", "shop.test")).toBe(false);
    expect(await isMissing("/preview/anything", "shop.test")).toBe(false);
  });
});
