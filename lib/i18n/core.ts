import type { id } from "./id";

/**
 * Everything about translation that does NOT hold the dictionaries.
 *
 * Browser code imports from here (and `./client`), never from `./index`: the
 * index imports both dictionaries for the server's synchronous `t()`, and one
 * import of it from a client component put BOTH languages, ~53 KB gzipped,
 * into the JS every page loads. In the browser each dictionary is its own
 * chunk, loaded for the one locale on screen (see `./client`).
 */

export type MessageKey = keyof typeof id;
export type Dictionary = Record<MessageKey, string>;

export const LOCALES = ["id", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "id";

/**
 * Coerce whatever the database holds into a Locale.
 *
 * The `lp_sites.locale` CHECK constraint already limits the column to values we
 * ship, but the row arrives here as an unchecked cast, and a deployment running
 * against a database where the migration has not been applied yet gets
 * `undefined`. Narrowing at that boundary keeps the Site type honest instead of
 * leaving `t` to paper over it on every single call.
 */
export function normalizeLocale(raw: unknown): Locale {
  return typeof raw === "string" && (LOCALES as readonly string[]).includes(raw)
    ? (raw as Locale)
    : DEFAULT_LOCALE;
}

/**
 * Look up a message, with optional `{name}` substitution.
 *
 * A missing key returns the key itself rather than an empty string: an
 * untranslated label reading "home.searchLabel" on screen is a bug anyone can
 * see and fix, while a blank one looks like a layout problem and survives.
 */
export function lookup(
  dict: Dictionary,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const raw: string = dict[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}

export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function translatorFor(dict: Dictionary): Translate {
  return (key, vars) => lookup(dict, key, vars);
}
