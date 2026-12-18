"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HomepageListing } from "@/lib/actions/landing-pages";
import type { Locale } from "@/lib/i18n/core";
import { useTFor } from "@/lib/i18n/client";
import { parseListingUrl } from "@/lib/listing-params";
import { LinkRow } from "./link-row";
import { Pager } from "./pager";
import { SearchField } from "./linkbio-search";
import { listingHref, type ListingState } from "./listing-url";

type Chip = { id: string; slug: string; name: string };

/**
 * The homepage's filter chips, list and pager — filtered in place.
 *
 * Tapping a chip used to be a link to `/?cat=…`, which re-rendered the whole
 * homepage on the server (profile, founder card, every query) to change one
 * list. Now the chip changes the URL with history.pushState and fetches ONLY
 * the list from /api/listing; the profile above never re-renders.
 *
 * What is kept from the link version, on purpose:
 *   - the URL still holds the filter (`?cat=a,b&page=2`), so a filtered view
 *     can be shared, reloaded and reached with the back button — and a reload
 *     renders exactly what the click showed, because app/page.tsx and the
 *     endpoint share one parser (lib/listing-params.ts);
 *   - chips and pager are still real links, so a middle-click or
 *     open-in-new-tab works and the page works without JavaScript.
 *
 * Lazy: a result is fetched the first time it is wanted — or when a pointer
 * rests on a chip, a moment before the click — and kept for the visit, so
 * toggling back and forth costs nothing. A newer click aborts an older fetch,
 * so a slow answer can never overwrite a newer one.
 *
 * Search still submits to the server: a typed query is unbounded, is never
 * cached server-side, and was not part of this change.
 */
export function LinkbioListing({
  initial,
  initialCategories,
  query,
  sort,
  chips,
  locale,
}: {
  initial: HomepageListing;
  initialCategories: string[];
  query: string;
  sort: string;
  chips: Chip[];
  locale: Locale;
}) {
  const t = useTFor(locale);
  const [categories, setCategories] = useState(initialCategories);
  const [listing, setListing] = useState(initial);
  const [loading, setLoading] = useState(false);
  const cache = useRef(new Map<string, HomepageListing>());
  const inflight = useRef<AbortController | null>(null);
  const listTop = useRef<HTMLDivElement>(null);

  const apiUrl = useCallback(
    (s: ListingState) => `/api/listing${listingHref(s).slice(1)}`,
    [],
  );

  // The server already answered the URL we were loaded with.
  useEffect(() => {
    cache.current.set(apiUrl({ categories: initialCategories, query, sort, page: initial.page }), initial);
  }, [apiUrl, initial, initialCategories, query, sort]);

  const fetchListing = useCallback(
    async (s: ListingState, signal?: AbortSignal): Promise<HomepageListing> => {
      const key = apiUrl(s);
      const hit = cache.current.get(key);
      if (hit) return hit;
      const res = await fetch(key, { signal });
      if (!res.ok) throw new Error(`listing ${res.status}`);
      const data = (await res.json()) as HomepageListing;
      cache.current.set(key, data);
      return data;
    },
    [apiUrl],
  );

  /** Show state `s`: chips at once, the list as soon as it arrives. */
  const show = useCallback(
    async (s: ListingState, opts: { push: boolean; scroll?: boolean }) => {
      setCategories(s.categories);
      if (opts.push) window.history.pushState(null, "", listingHref(s));

      inflight.current?.abort();
      const ctrl = new AbortController();
      inflight.current = ctrl;
      const cached = cache.current.get(apiUrl(s));
      if (!cached) setLoading(true);
      try {
        const data = cached ?? (await fetchListing(s, ctrl.signal));
        if (ctrl.signal.aborted) return;
        setListing(data);
        if (opts.scroll) listTop.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        // Whatever went wrong, the URL is right: let the server render it.
        window.location.assign(listingHref(s));
      } finally {
        if (inflight.current === ctrl) setLoading(false);
      }
    },
    [apiUrl, fetchListing],
  );

  // Back / forward through filters this component pushed. A history entry with
  // a different search term came from a server navigation, and the server
  // renders that one (this component remounts with new props — see home.tsx).
  useEffect(() => {
    const onPop = () => {
      const p = parseListingUrl(new URLSearchParams(window.location.search));
      if (window.location.pathname !== "/" || p.q !== query || p.sort !== sort) return;
      void show({ categories: p.categorySlugs, query, sort, page: p.page }, { push: false });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [query, sort, show]);

  const plainClick = (e: React.MouseEvent) =>
    e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

  const toggled = (slug: string): ListingState => ({
    categories: categories.includes(slug) ? categories.filter((c) => c !== slug) : [...categories, slug],
    query,
    sort,
    // Back to page 1: page 4 of the old filter is rarely a page at all under the new one.
    page: 1,
  });
  const allState: ListingState = { categories: [], query, sort, page: 1 };

  return (
    <>
      {/* Filter chips. Each toggles its category, several can be on at once
          (union, not intersection), and pressing an active chip turns it off. */}
      {chips.length > 1 && (
        <nav className="mt-7 flex flex-wrap justify-center gap-x-3 gap-y-3" aria-label={t("home.filterLabel")}>
          {chips.map((c) => {
            const on = categories.includes(c.slug);
            const next = toggled(c.slug);
            return (
              <Link
                key={c.id}
                href={listingHref(next)}
                aria-pressed={on}
                scroll={false}
                // Warm the cache while the pointer is on its way down.
                onPointerEnter={() => void fetchListing(next).catch(() => undefined)}
                onClick={(e) => {
                  if (!plainClick(e)) return;
                  e.preventDefault();
                  void show(next, { push: true });
                }}
                className={`relative rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  on
                    ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                    : "bg-[var(--accent-subtle)] text-[var(--primary)] hover:bg-[var(--primary)]/15"
                }`}
              >
                {c.name}
                {/* A red x on the corner of a selected chip: a mark saying which
                    way tapping goes, not a second control. */}
                {on && (
                  <span
                    aria-hidden
                    className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[0.625rem] font-bold leading-none text-white shadow-sm ring-2 ring-[var(--background)]"
                  >
                    ×
                  </span>
                )}
              </Link>
            );
          })}
          {categories.length > 0 && (
            <Link
              href={listingHref(allState)}
              scroll={false}
              onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                void show(allState, { push: true });
              }}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-[var(--muted)] underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Semua
            </Link>
          )}
        </nav>
      )}

      <SearchField total={listing.total} categories={categories} sort={sort} />

      {/* Scroll anchor for the pager, a little above the list. */}
      <div ref={listTop} className="scroll-mt-4" />

      {/* The previous list stays on screen, dimmed, while the next one loads —
          a list that blanks on every tap reads as "no products". */}
      <div aria-busy={loading} className={`transition-opacity duration-150 ${loading ? "pointer-events-none opacity-50" : ""}`}>
        {listing.items.length === 0 ? (
          <p className="mt-7 rounded-2xl bg-[var(--accent-subtle)] px-6 py-12 text-center text-sm text-[var(--muted)]">
            {query ? t("home.searchTryAgain") : t("home.empty")}
          </p>
        ) : (
          <ul className="mt-7 space-y-2.5">
            {listing.items.map((page, i) => (
              /* priority only for the first rows of page 1: on page two the top
                 rows are different products and the hint would preload the
                 wrong images. */
              <LinkRow key={page.id} page={page} priority={listing.page === 1 && i < 3} t={t} />
            ))}
          </ul>
        )}

        <Pager
          page={listing.page}
          pageCount={listing.pageCount}
          query={query}
          sort={sort}
          categories={categories}
          locale={locale}
          onNavigate={(p) => void show({ categories, query, sort, page: p }, { push: true, scroll: true })}
        />
      </div>
    </>
  );
}
