import { NextResponse } from "next/server";
import { getHomepageListing } from "@/lib/actions/landing-pages";
import { parseListingUrl } from "@/lib/listing-params";

/**
 * The homepage's product list, and nothing else — what the category chips and
 * the pager fetch instead of re-rendering the whole homepage on the server
 * (lib/templates/linkbio/listing.tsx).
 *
 * Same parser and same data function as app/page.tsx, so a click and a reload
 * of the resulting URL can never show different lists. The storefront comes
 * from the request's host inside getHomepageListing, exactly as for the page:
 * a domain only ever lists its own catalogue.
 *
 * Browser cache only (`private`), never a shared one: the answer depends on the
 * Host header, and a CDN keyed on path alone would hand one storefront's
 * catalogue to another.
 */
export async function GET(request: Request) {
  const { sort, q, page, categorySlugs } = parseListingUrl(new URL(request.url).searchParams);
  const listing = await getHomepageListing({ sort, q, page, categorySlugs });
  return NextResponse.json(listing, {
    headers: { "cache-control": "private, max-age=30", vary: "host" },
  });
}
