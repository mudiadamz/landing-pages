import { describe, expect, it } from "vitest";
import { parseListingSearchParams, parseListingUrl } from "@/lib/listing-params";
import { listingHref } from "@/lib/templates/linkbio/listing-url";

/**
 * The homepage (server), the /api/listing endpoint and the chips in the browser
 * all read the listing from the URL. They must agree, or a reload shows a
 * different list than the click did.
 */
describe("listing params", () => {
  it("defaults", () => {
    expect(parseListingUrl(new URLSearchParams(""))).toEqual({ sort: "newest", q: "", page: 1, categorySlugs: [] });
  });

  it("categories: comma list, trimmed, deduped, capped at 20", () => {
    const many = Array.from({ length: 30 }, (_, i) => `c${i}`).join(",");
    expect(parseListingUrl(new URLSearchParams("cat= ebook, tech,ebook,,")).categorySlugs).toEqual(["ebook", "tech"]);
    expect(parseListingUrl(new URLSearchParams(`cat=${many}`)).categorySlugs).toHaveLength(20);
  });

  it("junk page and sort fall back instead of failing", () => {
    expect(parseListingUrl(new URLSearchParams("page=-3&sort=evil")).page).toBe(1);
    expect(parseListingUrl(new URLSearchParams("page=abc")).page).toBe(1);
    expect(parseListingUrl(new URLSearchParams("sort=evil")).sort).toBe("newest");
    expect(parseListingUrl(new URLSearchParams("sort=popular")).sort).toBe("popular");
  });

  it("server searchParams and a URL give the same answer", () => {
    const url = new URLSearchParams("cat=a,b&q=%20python%20&page=2&sort=popular");
    expect(parseListingSearchParams({ cat: "a,b", q: " python ", page: "2", sort: "popular" })).toEqual(parseListingUrl(url));
  });

  it("round-trips through listingHref — what the chips push is what the server reads", () => {
    const state = { categories: ["ebook", "tech-book"], query: "go", sort: "popular", page: 3 };
    const href = listingHref(state);
    const back = parseListingUrl(new URL(href, "https://x.test").searchParams);
    expect(back).toEqual({ categorySlugs: state.categories, q: "go", sort: "popular", page: 3 });
  });
});
