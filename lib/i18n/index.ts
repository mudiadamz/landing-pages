import { en } from "./en";
import { id } from "./id";
import {
  DEFAULT_LOCALE,
  lookup,
  type Dictionary,
  type Locale,
  type MessageKey,
  type Translate,
} from "./core";

/**
 * The one way SERVER code gets a piece of user-facing text.
 *
 * A plain synchronous function, so it works the same in a Server Component, a
 * Server Action and a route handler. It holds both dictionaries, which costs
 * the server nothing — and is exactly why browser code must not import this
 * file: it would ship both languages to every visitor. Client components use
 * `useT()` / `useTFor()` from `@/lib/i18n/client`, which load only the locale
 * on screen; shared types and helpers live in `./core`.
 *
 * `locale` is an explicit argument rather than ambient state. A module-level
 * "current locale" would be wrong here in a way that is easy to miss: this is
 * one server handling several tenants at once, so a mutable global would leak
 * one visitor's language into another's response. Callers that need a
 * non-default locale pass it; see `localeForSite`.
 */

const DICTIONARIES: Record<Locale, Dictionary> = { id, en };

export function t(
  key: MessageKey,
  vars?: Record<string, string | number>,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return lookup(DICTIONARIES[locale] ?? DICTIONARIES[DEFAULT_LOCALE], key, vars);
}

/**
 * A `t` bound to one locale.
 *
 * Components take the storefront's locale as a prop and open with
 * `const t = translator(locale)`, after which every call in the body reads
 * exactly as it did when there was one language.
 */
export function translator(locale: Locale = DEFAULT_LOCALE): Translate {
  return (key, vars) => t(key, vars, locale);
}

export { DEFAULT_LOCALE, normalizeLocale } from "./core";
export type { Locale, MessageKey, Translate } from "./core";
