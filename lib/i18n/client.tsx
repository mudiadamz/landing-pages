"use client";

import { createContext, use, useContext, useMemo } from "react";
import {
  DEFAULT_LOCALE,
  normalizeLocale,
  translatorFor,
  type Dictionary,
  type Locale,
  type Translate,
} from "./core";

/**
 * Translation for client components: one dictionary per locale, each its own
 * chunk, loaded only for the locale actually on screen.
 *
 * The server keeps the synchronous `t()` in `./index`, which holds both
 * dictionaries. Importing that from a client component used to ship BOTH
 * languages (~53 KB gzipped) in the JS every page loads. Here each dictionary
 * is a dynamic import: a visitor downloads one, once, and the browser caches it
 * like any other immutable chunk.
 *
 * `use()` reads the dictionary promise. On the server the import resolves
 * during the render; in the browser hydration waits for the chunk, which is
 * started early (below) so it loads alongside the rest of the page's JS.
 */
const LOADERS: Record<Locale, () => Promise<Dictionary>> = {
  id: () => import("./id").then((m) => m.id),
  en: () => import("./en").then((m) => m.en),
};

/** One promise per locale for the life of the page: `use()` needs it stable. */
const loading = new Map<Locale, Promise<Dictionary>>();

export function loadDictionary(locale: Locale): Promise<Dictionary> {
  let p = loading.get(locale);
  if (!p) {
    p = LOADERS[locale]();
    loading.set(locale, p);
  }
  return p;
}

// Start fetching the page's dictionary as soon as this module runs, not when
// the first component asks for it mid-hydration. The root layout sets
// <html lang> to the request's locale.
if (typeof document !== "undefined") {
  void loadDictionary(normalizeLocale(document.documentElement.lang));
}

/**
 * The locale, for client components.
 *
 * Context rather than a module-level "current locale": the same module runs on
 * the server while rendering these components, where one process serves every
 * tenant at once, so a mutable global would leak one visitor's language into
 * another's response. Context is per-render, so it cannot.
 */
const Ctx = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: React.ReactNode;
}) {
  return <Ctx.Provider value={locale}>{children}</Ctx.Provider>;
}

export function useLocale(): Locale {
  return useContext(Ctx);
}

/**
 * `const t = useT();` at the top of a component, in the locale of the nearest
 * LocaleProvider (the default when there is none: the wrong language beats a
 * blank screen).
 */
export function useT(): Translate {
  return useTFor(useLocale());
}

/**
 * A `t` for an explicit locale, for components that are handed one as a prop.
 * Loads that locale's dictionary if the page has not already.
 */
export function useTFor(locale: Locale): Translate {
  const dict = use(loadDictionary(locale));
  return useMemo(() => translatorFor(dict), [dict]);
}
