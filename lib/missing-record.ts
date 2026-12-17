/**
 * "Does this record exist?", answered before the response starts.
 *
 * Every dynamic route in this app served a missing record as the 404 BODY under
 * a 200 status. The cause is that the response has already begun streaming by
 * the time `notFound()` runs inside the page, so the status is spent — a page
 * cannot set one. A rewrite from the proxy can, and the proxy runs first.
 *
 * So the check has to happen here, which means one indexed lookup on the request
 * path. That is a real cost, so it is:
 *   - scoped to the paths that can actually miss,
 *   - answered from an in-process cache for TTL_MS, and
 *   - fail-open: a Supabase hiccup renders the page rather than inventing a 404.
 */

const REST = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** Long enough that a crawler sweeping a sitemap costs one query per slug. */
const TTL_MS = 60_000;
/** A bound, so a scripted 404 sweep cannot grow this without limit. */
const MAX_ENTRIES = 500;

const cache = new Map<string, { exists: boolean; at: number }>();

function remember(key: string, exists: boolean) {
  if (cache.size >= MAX_ENTRIES) {
    // Oldest insertion first — Map preserves order, and this is a cache, not an
    // index: evicting the wrong one costs one query.
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { exists, at: Date.now() });
}

async function ask(url: string, cacheKey: string): Promise<boolean> {
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.exists;

  try {
    const res = await fetch(url, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
      // The proxy must not hang on a slow database; the page can decide later.
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return true; // fail open
    const rows = (await res.json()) as unknown[];
    const exists = Array.isArray(rows) && rows.length > 0;
    remember(cacheKey, exists);
    return exists;
  } catch {
    return true; // fail open
  }
}

/** Slugs are lowercase alphanumerics and hyphens; anything else cannot exist. */
const SLUG = /^[a-z0-9-]+$/;

/**
 * True when the path names a record that is definitely not there.
 *
 * Only the routes whose 404 is a real outcome rather than a typo'd URL — an
 * unmatched path already 404s on its own.
 */
/**
 * A published row of a per-storefront table (lp_pages, lp_posts) at this slug on
 * this host? The host is resolved first; an unknown host is not this guard's
 * problem to answer, so it says "not missing" and lets the page decide.
 */
async function missingOnSite(table: string, rawSlug: string, host: string): Promise<boolean> {
  const slug = decodeURIComponent(rawSlug).toLowerCase();
  if (!SLUG.test(slug)) return true;

  const siteKey = `site:${host}`;
  const cachedSite = cache.get(siteKey);
  if (cachedSite && Date.now() - cachedSite.at < TTL_MS && !cachedSite.exists) return false;

  let siteId: string | null = null;
  try {
    const res = await fetch(
      `${REST}/lp_sites?select=id&host=eq.${encodeURIComponent(host)}&limit=1`,
      {
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
        signal: AbortSignal.timeout(1500),
      },
    );
    if (!res.ok) return false;
    const rows = (await res.json()) as { id: string }[];
    siteId = rows[0]?.id ?? null;
  } catch {
    return false;
  }
  if (!siteId) return false;

  const exists = await ask(
    `${REST}/${table}?select=id&site_id=eq.${siteId}&slug=eq.${encodeURIComponent(slug)}&published=eq.true&limit=1`,
    `${table}:${siteId}:${slug}`,
  );
  return !exists;
}

export async function isMissingRecord(pathname: string, host: string): Promise<boolean> {
  if (!REST || !KEY) return false;

  // Editorial pages and blog posts are scoped per storefront; a draft is missing
  // too — both routes render drafts as not-found, on purpose.
  const page = /^\/p\/([^/]+)\/?$/.exec(pathname);
  if (page) return missingOnSite("lp_pages", page[1], host);

  const post = /^\/blog\/([^/]+)\/?$/.exec(pathname);
  if (post) return missingOnSite("lp_posts", post[1], host);

  const checkout = /^\/checkout\/([^/]+)\/?$/.exec(pathname);
  if (checkout) {
    const slug = decodeURIComponent(checkout[1]).toLowerCase();
    if (!SLUG.test(slug)) return true;

    // Existence ONLY — never publish state. An unpublished product is still
    // reachable by its owner (see getLandingPageForCheckout), so a guard that
    // 404'd drafts would lock a seller out of previewing their own page.
    // Products are global by slug, so no site lookup is needed here.
    const exists = await ask(
      `${REST}/lp_landing_pages?select=id&slug=eq.${encodeURIComponent(slug)}&limit=1`,
      `product:${slug}`,
    );
    return !exists;
  }

  // /preview/[slug] is deliberately absent. It is the surface an ad clicks into,
  // so it carries the strictest load budget in the app, and a lookup here would
  // be paid by every visitor to buy one 404 for the few who mistype a URL.
  return false;
}
