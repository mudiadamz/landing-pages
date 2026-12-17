/**
 * How often one address may ask /api/wa for the number.
 *
 * In memory, per server instance — on Vercel that is per warm function, so a
 * determined scraper spread across instances gets somewhat more than LIMIT.
 * That is acceptable for what it guards: a number a person sees on every click
 * anyway. The click token already stops crawlers; this stops one script from
 * looping on a token it lifted. A database-backed counter (like
 * lp_signup_attempts) is the upgrade if it is ever needed, at the cost of a
 * migration.
 */

/** Reveals allowed per address per window. A person needs one or two. */
export const WHATSAPP_REVEAL_LIMIT = 8;
export const WHATSAPP_REVEAL_WINDOW_MS = 10 * 60 * 1000;
/** Bound on remembered addresses, so a flood of new ones cannot grow memory without limit. */
const MAX_TRACKED = 5_000;

const hits = new Map<string, number[]>();

export function allowWhatsappReveal(ip: string | null, now: number = Date.now()): boolean {
  // No address (local dev, or a proxy not forwarding) — nothing to key on.
  if (!ip) return true;
  const since = now - WHATSAPP_REVEAL_WINDOW_MS;
  const recent = (hits.get(ip) ?? []).filter((t) => t > since);
  if (recent.length >= WHATSAPP_REVEAL_LIMIT) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.delete(ip); // re-insert so the Map's order stays oldest-first
  hits.set(ip, recent);
  if (hits.size > MAX_TRACKED) {
    const oldest = hits.keys().next().value;
    if (oldest !== undefined) hits.delete(oldest);
  }
  return true;
}

/** Tests only. */
export function resetWhatsappRate(): void {
  hits.clear();
}
