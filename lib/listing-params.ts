import type { HomepageSort } from "@/lib/actions/landing-pages";

/**
 * The homepage listing's URL parameters, parsed ONE way.
 *
 * Three readers: the homepage itself (app/page.tsx), the JSON endpoint the
 * category chips fetch from (app/api/listing/route.ts), and the chips in the
 * browser, which read the URL back after the back button. If any two of them
 * disagreed — say, on how many categories are allowed — a filter would render
 * one list on reload and another on a click. Pure, so the browser can use it.
 */
export type ListingParams = {
  sort: HomepageSort;
  q: string;
  page: number;
  categorySlugs: string[];
};

type Raw = string | string[] | null | undefined;

const one = (v: Raw) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseListingParams(get: (key: string) => Raw): ListingParams {
  const sort: HomepageSort = one(get("sort")) === "popular" ? "popular" : "newest";
  const q = one(get("q")).trim();
  const page = Math.max(1, parseInt(one(get("page")), 10) || 1);
  const cat = get("cat");
  // Category chips are a toggle set, carried as one comma-separated `cat`.
  // Deduped and capped: the parameter is user-editable and feeds an `in (...)`.
  const categorySlugs = [
    ...new Set(
      (Array.isArray(cat) ? cat.join(",") : cat ?? "")
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ].slice(0, 20);
  return { sort, q, page, categorySlugs };
}

/** From Next's `searchParams` object. */
export function parseListingSearchParams(sp: Record<string, string | string[] | undefined>): ListingParams {
  return parseListingParams((k) => sp[k]);
}

/** From a URLSearchParams (route handler, or `location.search` in the browser). */
export function parseListingUrl(params: URLSearchParams): ListingParams {
  return parseListingParams((k) => {
    const all = params.getAll(k);
    return all.length > 1 ? all : all[0];
  });
}
