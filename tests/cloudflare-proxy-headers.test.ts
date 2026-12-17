import { describe, expect, it } from "vitest";
import { withTrustedProxyHeaders } from "../cloudflare/proxy-headers.mjs";

/**
 * The Worker entry's header filter (cloudflare/proxy-headers.mjs).
 *
 * Worth a test because both failures are silent: a forged X-Forwarded-For
 * doesn't break anything, it just quietly turns every per-IP limit into no
 * limit; a forged X-Forwarded-Host renders a perfectly good page — of the wrong
 * storefront.
 */
const fix = (url: string, headers: Record<string, string>) =>
  withTrustedProxyHeaders(new Request(url, { headers })).headers;

describe("withTrustedProxyHeaders", () => {
  it("takes the client IP from CF-Connecting-IP, not from what the client sent", () => {
    const h = fix("https://admuiux.com/api/wa", {
      "cf-connecting-ip": "203.0.113.7",
      "x-forwarded-for": "1.2.3.4, 203.0.113.7",
      "x-real-ip": "1.2.3.4",
    });
    expect(h.get("x-forwarded-for")).toBe("203.0.113.7");
    expect(h.get("x-real-ip")).toBe("203.0.113.7");
  });

  it("drops a client-sent IP when Cloudflare gave none", () => {
    const h = fix("https://admuiux.com/", { "x-forwarded-for": "1.2.3.4", "x-real-ip": "1.2.3.4" });
    expect(h.get("x-forwarded-for")).toBeNull();
    expect(h.get("x-real-ip")).toBeNull();
  });

  it("takes the host from the routed URL, not from X-Forwarded-Host", () => {
    const h = fix("https://admuiux.com/panel", { "x-forwarded-host": "other-storefront.example" });
    expect(h.get("x-forwarded-host")).toBe("admuiux.com");
    expect(h.get("x-forwarded-proto")).toBe("https");
  });

  it("keeps the port for local wrangler dev", () => {
    const h = fix("http://localhost:8787/", {});
    expect(h.get("x-forwarded-host")).toBe("localhost:8787");
    expect(h.get("x-forwarded-proto")).toBe("http");
  });

  it("leaves every other header alone", () => {
    const h = fix("https://admuiux.com/", { cookie: "sb=1", "user-agent": "UA" });
    expect(h.get("cookie")).toBe("sb=1");
    expect(h.get("user-agent")).toBe("UA");
  });
});
