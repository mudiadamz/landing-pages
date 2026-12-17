/**
 * The floating "chat on WhatsApp" button: what an admin may type, and the
 * wa.me link it turns into. Pure — no crypto, no database — so the panel form,
 * the API route and the tests all share one definition of a valid number.
 *
 * The number itself is the thing being protected. It is never rendered into a
 * page: it is stored sealed (lib/whatsapp-secret.ts) and handed out one click at
 * a time by POST /api/wa. Everything in this file is safe to ship to a browser.
 */

/** Longest pre-filled message we accept. wa.me itself takes far more; a chat opener does not need it. */
export const WHATSAPP_MESSAGE_MAX = 300;

/**
 * A phone number as wa.me wants it: country code + number, digits only.
 *
 * Indonesian admins type numbers the local way, so the common local shapes are
 * rewritten to +62: "0812…" (trunk prefix) and "812…" (no prefix at all). An
 * explicit "+" means "this is already international" and is only stripped.
 * Returns "" for anything that is not a plausible E.164 number (8–15 digits).
 */
export function normalizeWhatsappPhone(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const international = trimmed.startsWith("+") || trimmed.startsWith("00");
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("00")) digits = digits.slice(2);
  if (!international) {
    if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
    else if (digits.startsWith("8")) digits = `62${digits}`;
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : "";
}

/** The opener typed into the chat for the visitor. Single spaces, no control characters. */
export function normalizeWhatsappMessage(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, WHATSAPP_MESSAGE_MAX);
}

/** The link a click resolves to. Built on the server only — see /api/wa. */
export function buildWhatsappUrl(phone: string, message: string): string {
  const text = normalizeWhatsappMessage(message);
  return `https://wa.me/${phone}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** "6281234567890" → "+6281234567890", for the panel field only. */
export function displayWhatsappPhone(phone: string): string {
  return phone ? `+${phone}` : "";
}
