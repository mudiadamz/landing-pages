"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n/core";
import { useTFor } from "@/lib/i18n/client";

/**
 * Search for the link-in-bio homepage: an icon in the top row and a field below
 * the profile that submits to the server.
 *
 * It used to filter in the browser over the rows already rendered, which was
 * fine while the whole catalogue fitted in one page and quietly wrong the moment
 * it did not — a match on page three was unfindable. The field is a GET form
 * now: the query goes to the server, the server matches, and the URL holds the
 * state, so a search can be linked, shared and reloaded.
 *
 * Split into a provider and two pieces because the icon and the field sit at
 * opposite ends of the layout. The provider takes server-rendered children and
 * passes them through, so the homepage stays a server component.
 */

type SearchCtx = {
  open: boolean;
  setOpen: (v: boolean) => void;
  /** Bumped each time the visitor asks for the field: the field focuses on it. */
  focusTick: number;
  openAndFocus: () => void;
  query: string;
  locale: Locale;
};

const Ctx = createContext<SearchCtx | null>(null);

function useSearch(): SearchCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("Linkbio search components must sit inside SearchProvider");
  return ctx;
}

export function SearchProvider({
  query,
  locale,
  children,
}: {
  query: string;
  locale: Locale;
  children: React.ReactNode;
}) {
  // Open when a search is active: arriving on /?q=novel with the field collapsed
  // would show filtered results and no visible reason why.
  const [open, setOpen] = useState(!!query);
  // A counter, not a flag: the icon lives in another component, and a second
  // tap while the field is already open must focus it again.
  const [focusTick, setFocusTick] = useState(0);
  const value = useMemo(
    () => ({
      open,
      setOpen,
      focusTick,
      openAndFocus: () => {
        setOpen(true);
        setFocusTick((n) => n + 1);
      },
      query,
      locale,
    }),
    [open, focusTick, query, locale],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * The icon, for the top row beside the account and language controls.
 *
 * Always opens and focuses the field, never closes it: the field sits below the
 * profile, so a tap here has to take the visitor (and the caret) to it. The
 * field's own × closes it.
 */
export function SearchToggle() {
  const { open, openAndFocus, locale } = useSearch();
  const t = useTFor(locale);
  return (
    <button
      type="button"
      onClick={openAndFocus}
      aria-expanded={open}
      aria-label={t("home.searchOpen")}
      title={t("home.searchOpen")}
      // A filled colour circle, the same size as the language flag beside it:
      // bare grey glyphs next to a coloured flag looked unfinished.
      className="flex h-9 w-9 items-center justify-center rounded-full transition-all duration-150 hover:bg-[var(--accent-subtle)] active:scale-[0.95]"
    >
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full bg-[linear-gradient(135deg,#38bdf8,#2563eb)] text-white ring-1 ring-black/10 dark:ring-white/20 ${
          open ? "ring-2 ring-[#38bdf8]/60 ring-offset-1 ring-offset-[var(--background)]" : ""
        }`}
      >
        <SearchIcon className="h-3.5 w-3.5" strokeWidth={2.75} />
      </span>
    </button>
  );
}

/** The field. A GET form, so the browser owns the navigation. */
export function SearchField({
  total,
  categories = [],
  sort,
}: {
  total: number;
  /** Carried as hidden fields: a GET form submits only its own inputs, so
      without these, searching would silently clear the category filter. */
  categories?: string[];
  sort?: string;
}) {
  const { open, setOpen, focusTick, query, locale } = useSearch();
  const t = useTFor(locale);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus only when the visitor asked (focusTick > 0), never on a page that
  // loaded WITH a query: at that point they are reading results, not typing.
  // focus() also scrolls the field into view.
  useEffect(() => {
    if (focusTick > 0) inputRef.current?.focus();
  }, [focusTick]);

  if (!open) return null;

  return (
    <form method="GET" action="/" className="mt-5">
      {categories.length > 0 && <input type="hidden" name="cat" value={categories.join(",")} />}
      {sort && sort !== "newest" && <input type="hidden" name="sort" value={sort} />}
      <div className="flex items-center gap-2 rounded-xl bg-[var(--card)] px-3 py-2.5 transition-colors focus-within:bg-[var(--accent-subtle)]">
        <SearchIcon className="h-4 w-4 shrink-0 text-[var(--muted)]" />
        <input
          ref={inputRef}
          type="search"
          name="q"
          defaultValue={query}
          placeholder={t("home.searchPlaceholder")}
          aria-label={t("home.searchLabel")}
          // 16px on phones: under that, Safari zooms the page on focus and never
          // zooms back out.
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[var(--muted)] sm:text-sm"
        />
        {query ? (
          /* A link, not a reset button: clearing a search means going back to the
             unfiltered page, which is a navigation. */
          <Link
            href="/"
            aria-label={t("home.searchClear")}
            className="-mr-1 shrink-0 rounded-lg p-1.5 text-[var(--muted)] transition-colors hover:text-foreground"
          >
            <CloseIcon className="h-4 w-4" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t("home.searchClose")}
            className="-mr-1 shrink-0 rounded-lg p-1.5 text-[var(--muted)] transition-colors hover:text-foreground"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        )}
      </div>
      {query && (
        <p className="mt-2 px-1 text-xs text-[var(--muted)]">
          {total === 0 ? t("home.searchNoMatch") : `${total} hasil untuk "${query}"`}
        </p>
      )}
    </form>
  );
}

function SearchIcon({ className, strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} viewBox="0 0 24 24" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}
