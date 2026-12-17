import { revalidateTag, updateTag } from "next/cache";

/**
 * Expire an `unstable_cache` tag after a write — from a Server Action OR a route
 * handler.
 *
 * `revalidateTag(tag, "max")` is what actually reaches `unstable_cache`
 * entries (docs/architecture.md I3). `updateTag` is kept for what it adds inside
 * a Server Action — the admin's own next render reads fresh — but it THROWS
 * anywhere else, and the MCP endpoint (app/api/mcp) runs these same actions from
 * a route handler. So: try it, and always revalidate.
 */
export function expireTag(tag: string): void {
  try {
    updateTag(tag);
  } catch {
    /* not inside a Server Action — revalidateTag below covers it */
  }
  revalidateTag(tag, "max");
}
