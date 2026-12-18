import { revalidateTag, updateTag } from "next/cache";

/**
 * Expire an `unstable_cache` tag after a write — from a Server Action OR a route
 * handler. Every writer goes through this, not `revalidateTag` directly.
 *
 * `revalidateTag(tag, { expire: 0 })` is what reaches `unstable_cache` entries
 * (docs/architecture.md I3), and expires them NOW. `"max"` only marks them
 * stale: the next read still returns the old value and refreshes it in the
 * background — so the MCP endpoint read its own write back as the value before
 * it, and the first visitor after a save saw the old page.
 *
 * `updateTag` is kept for what it adds inside a Server Action — the admin's own
 * next render reads fresh — but it THROWS anywhere else, and the MCP endpoint
 * (app/api/mcp) runs these same actions from a route handler. So: try it, and
 * always expire.
 */
export function expireTag(tag: string): void {
  try {
    updateTag(tag);
  } catch {
    /* not inside a Server Action — revalidateTag below covers it */
  }
  revalidateTag(tag, { expire: 0 });
}
