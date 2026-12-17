import { NextResponse } from "next/server";
import { currentSiteId } from "@/lib/site-resolve";
import { buildWhatsappUrl } from "@/lib/whatsapp-config";
import { openPhone, verifyClickToken } from "@/lib/whatsapp-secret";
import { readStoredWhatsapp } from "@/lib/whatsapp-store";
import { allowWhatsappReveal } from "@/lib/whatsapp-rate";

/**
 * POST /api/wa — the one place a storefront's WhatsApp number leaves the server.
 *
 * The floating button has no href: a crawler reading the page finds no number
 * and no link to follow. A click posts the token the page was rendered with and
 * gets back the wa.me URL. Refused, in order, when:
 *   - the request is not from one of our own pages (Fetch Metadata / Origin),
 *   - the token is missing, forged, for another storefront, too fresh or stale,
 *   - this address has asked too often (lib/whatsapp-rate.ts),
 *   - the storefront has no number, or the stored one no longer opens.
 * GET is not handled, so following the URL as a link gets a 405 and nothing else.
 */

const NO_STORE = {
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};

function deny(code: string, status: number) {
  return NextResponse.json({ ok: false, code }, { status, headers: NO_STORE });
}

function sameOrigin(req: Request): boolean {
  // Sent by every current browser; a cross-site or direct navigation says otherwise.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The visitor's address as Vercel's edge saw it; null when there is none worth keying on. */
function clientIp(req: Request): string | null {
  const raw =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "";
  return raw ? raw.slice(0, 64) : null;
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return deny("origin", 403);

  const body = (await req.json().catch(() => null)) as { t?: unknown } | null;
  const siteId = await currentSiteId();

  const verdict = verifyClickToken(body?.t, siteId);
  if (verdict === "too_fast") return deny("too_fast", 425);
  if (verdict === "stale") return deny("stale", 409);
  if (verdict !== "ok") return deny("invalid", 403);

  if (!allowWhatsappReveal(clientIp(req))) return deny("rate", 429);

  const stored = await readStoredWhatsapp(siteId);
  const phone = openPhone(stored.phone);
  if (!phone) return deny("off", 404);

  return NextResponse.json(
    { ok: true, url: buildWhatsappUrl(phone, stored.message) },
    { headers: NO_STORE },
  );
}
