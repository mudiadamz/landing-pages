/**
 * Cloudflare Workers adapter (@opennextjs/cloudflare) — where Next keeps its
 * cache once there is no Vercel underneath it.
 *
 * Every per-tenant read is `unstable_cache` + `revalidateTag` (docs/architecture.md
 * I2, I3). On Vercel the data cache came with the platform; on Workers each
 * piece has to be named, and the default for every one of them is "dummy",
 * which caches nothing and drops every invalidation without a word:
 *
 *   incrementalCache  R2 bucket — the cached values themselves (unstable_cache
 *                     entries, ISR route handlers like /api/epub-cover) — read
 *                     through the regional cache (Cache API in the data center the
 *                     Worker runs in, i.e. Singapore: wrangler.jsonc → placement).
 *                     Measured without it: every read paid an R2 round trip, and a
 *                     home page chains ~8 rounds of them. The tag check below is
 *                     NOT skipped on a regional hit (bypassTagCacheOnCacheHit stays
 *                     false — the only setting compatible with our
 *                     `revalidateTag(tag, { expire: 0 })` in expireTag), so invalidation is
 *                     as exact as before; the entry is refreshed from R2 in the
 *                     background.
 *   tagCache          Durable Objects (sharded) — when each tag was last
 *                     revalidated. This is what makes `revalidateTag` reach every
 *                     isolate: an entry older than its tag's revalidation is stale.
 *                     Strongly consistent, unlike a KV tag cache (up to 60 s of
 *                     storefronts still showing the old hero after a save).
 *                     Was D1 first; measured, each tag check cost 40–80 ms from
 *                     Singapore (the "apac" D1 is not there) and a home page
 *                     chains several. The objects are created next to the Worker
 *                     that first calls them, i.e. Singapore. `regionalCache` keeps
 *                     a tag lookup in the Cache API for 5 s; a write clears it in
 *                     the data center it happens in — and with targeted placement
 *                     every request, panel saves included, runs in that one.
 *   queue             in-memory, through the WORKER_SELF_REFERENCE binding —
 *                     only time-based revalidation (`export const revalidate`)
 *                     needs it; nothing here is busy enough for a Durable
 *                     Object queue.
 *
 * Bindings named here are declared in wrangler.jsonc.
 */
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import doShardedTagCache from "@opennextjs/cloudflare/overrides/tag-cache/do-sharded-tag-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, { mode: "long-lived" }),
  tagCache: doShardedTagCache({ baseShardSize: 4, regionalCache: true }),
  queue: memoryQueue,
});
