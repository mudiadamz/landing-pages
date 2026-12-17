import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Server-only half of the WhatsApp button: keeping the number out of reach of
 * anything that is not a person clicking.
 *
 * Why the number is SEALED in the database rather than stored as text:
 * lp_site_settings is readable by anyone (public select policy — custom JS and
 * tracking ids are rendered on public pages), and the anon key that reads it is
 * in every page's JavaScript. A plain number there is one PostgREST call away
 * from a scraper, whatever the page does or does not render.
 *
 * Why a CLICK TOKEN: the number leaves the server only in answer to a POST
 * carrying a token we signed when we rendered the page, at least MIN_AGE_MS old.
 * Crawlers fetch pages; they do not POST back to them, and a bare request
 * without a page behind it has no token to send.
 *
 * Neither makes the number secret from a person: whoever clicks sees it in
 * WhatsApp, which is the point of the button. They stop it being HARVESTED.
 */

/**
 * Root key. WHATSAPP_CONTACT_SECRET if set; otherwise the service role key,
 * which is present wherever this runs and never leaves the server. Note the
 * consequence: rotating whichever one is in use makes the stored number
 * unreadable, and the button switches itself off until an admin saves it again.
 */
function rootSecret(): string | null {
  return process.env.WHATSAPP_CONTACT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

/** One key per purpose, so a token and a ciphertext never share a key. */
function subKey(purpose: "seal" | "click"): Buffer | null {
  const root = rootSecret();
  return root ? createHmac("sha256", root).update(`whatsapp:${purpose}`).digest() : null;
}

const SEAL_VERSION = "v1";

/**
 * Encrypt a normalized number for storage (AES-256-GCM). Null when the server
 * has no secret to seal with — the caller must refuse to save rather than store
 * the number in the clear.
 */
export function sealPhone(phone: string): string | null {
  const key = subKey("seal");
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(phone, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [SEAL_VERSION, iv, tag, body].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** The number back out, or "" for anything that does not open — tampered, wrong key, or empty. */
export function openPhone(sealed: unknown): string {
  if (typeof sealed !== "string" || !sealed) return "";
  const key = subKey("seal");
  if (!key) return "";
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== SEAL_VERSION || !iv || !tag || !body) return "";
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const out = Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]);
    return out.toString("utf8");
  } catch {
    return "";
  }
}

/** A click sooner than this after the page was rendered did not come from a person. */
export const CLICK_MIN_AGE_MS = 1_000;
/** A page left open longer than this has to be reloaded; a harvested token expires with it. */
export const CLICK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function signClick(payload: string, key: Buffer): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

/** Stamp the page at render time. Bound to the storefront, so one site's token opens no other. */
export function issueClickToken(siteId: string, now: number = Date.now()): string {
  const key = subKey("click");
  const issued = now.toString(36);
  return key ? `${issued}.${signClick(`${issued}.${siteId}`, key)}` : "";
}

export type ClickVerdict = "ok" | "too_fast" | "stale" | "invalid";

export function verifyClickToken(raw: unknown, siteId: string, now: number = Date.now()): ClickVerdict {
  const key = subKey("click");
  if (!key || typeof raw !== "string") return "invalid";
  const [issued, mac] = raw.split(".");
  if (!issued || !mac) return "invalid";
  const expected = Buffer.from(signClick(`${issued}.${siteId}`, key));
  const got = Buffer.from(mac);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return "invalid";
  const at = parseInt(issued, 36);
  if (!Number.isFinite(at)) return "invalid";
  const age = now - at;
  if (age < 0 || age > CLICK_MAX_AGE_MS) return "stale";
  if (age < CLICK_MIN_AGE_MS) return "too_fast";
  return "ok";
}
