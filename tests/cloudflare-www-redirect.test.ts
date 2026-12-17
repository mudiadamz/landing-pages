import { describe, expect, it } from "vitest";
import { wwwRedirect } from "../cloudflare/www-redirect.mjs";

/**
 * The Worker's www → apex redirect (cloudflare/www-redirect.mjs). Silent if it
 * breaks: www would render the canonical storefront as a duplicate site.
 */
describe("wwwRedirect", () => {
  it("sends www to the apex, keeping path and query", () => {
    const res = wwwRedirect(new Request("https://www.admuiux.com/checkout/x?ref=ig"));
    expect(res?.status).toBe(307);
    expect(res?.headers.get("location")).toBe("https://admuiux.com/checkout/x?ref=ig");
  });

  it("leaves every other host to the app", () => {
    expect(wwwRedirect(new Request("https://admuiux.com/"))).toBeNull();
    expect(wwwRedirect(new Request("https://landing-pages.mudi-adamz.workers.dev/"))).toBeNull();
    expect(wwwRedirect(new Request("http://localhost:8787/"))).toBeNull();
  });
});
