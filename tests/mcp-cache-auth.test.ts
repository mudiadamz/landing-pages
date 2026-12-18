import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Two ways the MCP endpoint lost writes or calls (2026-12-17):
 *  - expireTag used revalidateTag(tag, "max"): entries only went stale, so the
 *    next read — settings_update's own read-back, settings_get, the next
 *    visitor — still got the value from before the save.
 *  - Parallel calls on cold isolates each asked for a magic link; each new one
 *    voids the last, so all but one failed "Email link is invalid or has expired".
 */

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn(), updateTag: vi.fn() }));
vi.mock("next/cache", () => cache);

const supa = vi.hoisted(() => ({ generateLink: vi.fn(), verifyOtp: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ auth: { admin: { generateLink: supa.generateLink } } }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { verifyOtp: supa.verifyOtp } }),
}));

describe("expireTag", () => {
  beforeEach(() => vi.clearAllMocks());

  it("expires the tag at once, not stale-while-revalidate", async () => {
    const { expireTag } = await import("@/lib/cache-expire");
    expireTag("custom-js");
    expect(cache.revalidateTag).toHaveBeenCalledWith("custom-js", { expire: 0 });
  });

  it("still expires outside a Server Action, where updateTag throws", async () => {
    cache.updateTag.mockImplementationOnce(() => {
      throw new Error("updateTag can only be called from within a Server Action");
    });
    const { expireTag } = await import("@/lib/cache-expire");
    expireTag("hero-config");
    expect(cache.revalidateTag).toHaveBeenCalledWith("hero-config", { expire: 0 });
  });
});

describe("ownerClient sign-in", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv("MCP_USER_EMAIL", "owner@example.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    supa.generateLink.mockResolvedValue({ data: { properties: { hashed_token: "h" } }, error: null });
  });

  const replaced = { data: { session: null }, error: { message: "Email link is invalid or has expired" } };
  const session = { data: { session: { expires_at: Math.floor(Date.now() / 1000) + 3600 } }, error: null };

  it("asks for a fresh link when another isolate's link replaced its own", async () => {
    supa.verifyOtp.mockResolvedValueOnce(replaced).mockResolvedValueOnce(session);
    const { ownerClient } = await import("@/lib/mcp/auth");
    await expect(ownerClient()).resolves.toBeTruthy();
    expect(supa.generateLink).toHaveBeenCalledTimes(2);
  });

  it("gives up after a few tries", async () => {
    supa.verifyOtp.mockResolvedValue(replaced);
    const { ownerClient } = await import("@/lib/mcp/auth");
    await expect(ownerClient()).rejects.toThrow(/invalid or has expired/);
    expect(supa.generateLink).toHaveBeenCalledTimes(4);
  });

  it("does not retry other failures", async () => {
    supa.verifyOtp.mockResolvedValue({ data: { session: null }, error: { message: "User banned" } });
    const { ownerClient } = await import("@/lib/mcp/auth");
    await expect(ownerClient()).rejects.toThrow(/User banned/);
    expect(supa.generateLink).toHaveBeenCalledTimes(1);
  });
});
