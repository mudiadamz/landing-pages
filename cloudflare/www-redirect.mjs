/**
 * www.<domain> → <domain>, same path and query.
 *
 * Vercel did this from its domain settings (307 to the apex). On Workers the
 * route for www.admuiux.com reaches the app, which does not know "www.…" as a
 * site and would quietly render the canonical storefront there — a second copy of
 * every page under another host. 307, as Vercel answered, so nothing that cached
 * the old answer behaves differently.
 *
 * @param {Request} request
 * @returns {Response | null} the redirect, or null when the host has no www.
 */
export function wwwRedirect(request) {
  const url = new URL(request.url);
  if (!url.hostname.startsWith("www.")) return null;
  url.hostname = url.hostname.slice(4);
  return Response.redirect(url.toString(), 307);
}
