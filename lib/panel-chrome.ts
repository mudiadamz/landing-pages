/**
 * The panel shell's remembered state: is the desktop sidebar collapsed?
 *
 * A cookie rather than localStorage, for the same reason the theme is a cookie:
 * the layout is a server component, so it can read this and render the collapsed
 * width in the FIRST paint. Read on the client instead and every page load would
 * draw a 256px sidebar and then snap it to 64px after hydration.
 *
 * Framework-free so the server layout and the client toggle can share it.
 */
export const PANEL_SIDEBAR_COOKIE = "panel_sidebar";

/** A year. It is a preference, not a session. */
export const PANEL_SIDEBAR_MAX_AGE = 60 * 60 * 24 * 365;

const COLLAPSED = "collapsed";

export function isSidebarCollapsed(value: string | null | undefined): boolean {
  return value === COLLAPSED;
}

/** The `document.cookie` string that records a new choice. */
export function sidebarCookie(collapsed: boolean): string {
  const value = collapsed ? COLLAPSED : "open";
  return `${PANEL_SIDEBAR_COOKIE}=${value}; path=/; max-age=${PANEL_SIDEBAR_MAX_AGE}; samesite=lax`;
}

/**
 * Which menu groups are folded. Same reasoning as above: a cookie, so the
 * layout renders the folded groups folded in the first paint instead of
 * opening every group and snapping some shut after hydration.
 *
 * Value: group ids joined by "." (ids are [a-z] only, so no escaping).
 */
export const PANEL_GROUPS_COOKIE = "panel_groups";

export function parseFoldedGroups(value: string | null | undefined): string[] {
  if (!value) return [];
  return value.split(".").filter((g) => /^[a-z]{1,24}$/.test(g)).slice(0, 20);
}

export function foldedGroupsCookie(folded: readonly string[]): string {
  const value = [...new Set(folded)].filter((g) => /^[a-z]{1,24}$/.test(g)).join(".");
  return `${PANEL_GROUPS_COOKIE}=${value}; path=/; max-age=${PANEL_SIDEBAR_MAX_AGE}; samesite=lax`;
}

/**
 * Compact panel (2026-12-03, Adam: "more compact panel, so I can see everything
 * on a single screen").
 *
 * On desktop the panel's root font size drops to 14px. Every Tailwind size is
 * in rem, so this one rule shrinks text, padding, gaps, row heights and the
 * sidebar together, in proportion — no page has to be touched. Emitted by the
 * panel layout only, so storefronts keep 16px.
 *
 * Phones keep 16px on purpose: iOS zooms into any field whose text is under
 * 16px when it gets focus, and a thumb needs the bigger targets anyway.
 *
 * The page-level density rules (big paddings and gaps) live in app/globals.css
 * under [data-panel].
 */
export const PANEL_DENSITY_CSS = "@media (min-width:768px){html{font-size:87.5%}}";
