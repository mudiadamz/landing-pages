/**
 * Rebuild the proxy headers from what Cloudflare itself guarantees.
 *
 * Vercel overwrote X-Forwarded-Host / X-Forwarded-For / X-Real-IP at its edge,
 * so the app could trust them — and it does, in a dozen places (site
 * resolution, OAuth return, the WhatsApp and signup rate limits, excluded IPs,
 * Meta CAPI). Cloudflare does NOT: a header the visitor sends reaches the Worker
 * untouched, and OpenNext then copies X-Forwarded-Host over Host. Unfiltered:
 *   - `X-Forwarded-For: 1.2.3.4` gives every request a fresh "IP", which turns
 *     the per-IP limits on /api/wa and signup into no limit at all;
 *   - `X-Forwarded-Host: <another storefront>` makes this domain render as that
 *     one, and makes a non-canonical domain look canonical to the host checks.
 *
 * The trusted sources: the URL the request was routed by, and CF-Connecting-IP
 * (set by Cloudflare's edge, overwritten if a client sends it). A request with no
 * CF-Connecting-IP — the WORKER_SELF_REFERENCE revalidation fetches, local
 * `wrangler dev` — gets no client IP rather than a forged one.
 *
 * Its own module so tests/cloudflare-proxy-headers.test.ts can import it without
 * a Worker build (cloudflare/worker.mjs imports .open-next/, which only exists
 * after `pnpm cf:build`).
 *
 * @param {Request} request
 * @returns {Request}
 */
export function withTrustedProxyHeaders(request) {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", url.protocol.replace(":", ""));
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) {
    headers.set("x-forwarded-for", ip);
    headers.set("x-real-ip", ip);
  } else {
    headers.delete("x-forwarded-for");
    headers.delete("x-real-ip");
  }
  return new Request(request, { headers });
}
