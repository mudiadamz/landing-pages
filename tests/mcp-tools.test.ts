import { describe, it, expect } from "vitest";
import { cleanDetails } from "@/lib/mcp/tools/products";
import { mergeSetting } from "@/lib/mcp/tools/site";
import { MCP_TOOLS } from "@/lib/mcp/tools";

/**
 * updateLandingPagePricing writes whatever object it is handed. Through the
 * panel that object is built by a form; through MCP it is built by an AI — so
 * the allowlist in front of it is the only thing between "set the price" and
 * "set user_id". These pin it, and the partial-update merge for settings.
 */

describe("cleanDetails", () => {
  it("passes the product fields the panel edits", () => {
    expect(
      cleanDetails({ price: 49000, is_free: false, thumbnail_url: " https://x/y.webp ", cta_action: "checkout" }),
    ).toEqual({ price: 49000, is_free: false, thumbnail_url: "https://x/y.webp", cta_action: "checkout" });
  });

  it("clears with null and with an empty string", () => {
    expect(cleanDetails({ price_discount: null, cta_note: "  " })).toEqual({ price_discount: null, cta_note: null });
  });

  it("refuses columns the form never writes", () => {
    for (const key of ["user_id", "view_count", "published", "slug", "html_content", "id"]) {
      expect(() => cleanDetails({ [key]: "x" })).toThrow(/not an editable field/);
    }
  });

  it("refuses wrong types and unknown enum values", () => {
    expect(() => cleanDetails({ price: "49000" })).toThrow(/must be a number/);
    expect(() => cleanDetails({ price: Number.NaN })).toThrow(/must be a number/);
    expect(() => cleanDetails({ is_free: null })).toThrow(/true or false/);
    expect(() => cleanDetails({ related_product_ids: [1, 2] })).toThrow(/list of strings/);
    expect(() => cleanDetails({ cta_action: "buy" })).toThrow(/one of/);
    expect(() => cleanDetails([1])).toThrow(/object/);
  });
});

describe("mergeSetting", () => {
  it("keeps what a partial object update leaves out", () => {
    expect(mergeSetting({ gtmId: "GTM-A", tawkPropertyId: "p" }, { gtmId: "GTM-B" })).toEqual({
      gtmId: "GTM-B",
      tawkPropertyId: "p",
    });
  });

  it("replaces lists and strings whole", () => {
    expect(mergeSetting([{ a: 1 }], [{ b: 2 }])).toEqual([{ b: 2 }]);
    expect(mergeSetting("old();", "new();")).toBe("new();");
  });
});

describe("tool list", () => {
  it("has unique names, and every delete asks for confirmation", () => {
    const names = MCP_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of MCP_TOOLS.filter((t) => t.annotations.destructiveHint)) {
      const required = (tool.inputSchema.required as string[]) ?? [];
      expect(required.some((r) => r.startsWith("confirm_")), tool.name).toBe(true);
    }
  });
});
