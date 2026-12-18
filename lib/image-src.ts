/**
 * A plain <img>'s src and srcSet, routed through Next's image resizer when the
 * resizer is allowed to fetch the address.
 *
 * Some images are addresses an owner typed (a cover, a founder photo) and can
 * point anywhere, so they cannot use next/image: it refuses hosts missing from
 * `images.remotePatterns` in next.config.ts. Those stay as they are. Supabase
 * Storage and this site's own files are allowed, and those are the ones that
 * matter: an uploaded 2 MB phone photo shown as a 15rem banner.
 *
 * Widths must be in Next's default deviceSizes or imageSizes, or the resizer
 * answers 400.
 */

const ALLOWED_WIDTHS = new Set([
  16, 32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840,
]);

/** Can /_next/image fetch this? Mirrors remotePatterns (`**.supabase.co`). */
export function resizable(url: string): boolean {
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith(".supabase.co");
  } catch {
    return false;
  }
}

function resized(url: string, width: number, quality: number): string {
  if (!ALLOWED_WIDTHS.has(width)) throw new Error(`image width ${width} is not one Next allows`);
  return `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=${quality}`;
}

/**
 * `widths` with "w" descriptors (pair with a `sizes` attribute), for images
 * whose drawn width depends on the screen, like a full-width cover.
 */
export function responsiveImage(
  url: string,
  widths: number[],
  quality = 75,
): { src: string; srcSet?: string } {
  if (!url || !resizable(url)) return { src: url };
  const sorted = [...widths].sort((a, b) => a - b);
  return {
    src: resized(url, sorted[sorted.length - 1], quality),
    srcSet: sorted.map((w) => `${resized(url, w, quality)} ${w}w`).join(", "),
  };
}

/**
 * A fixed-size image (an avatar): the width for 1x screens and twice that for
 * 2x, each rounded up to a width Next allows.
 */
export function fixedImage(url: string, cssWidth: number, quality = 75): { src: string; srcSet?: string } {
  if (!url || !resizable(url)) return { src: url };
  const up = (w: number) => [...ALLOWED_WIDTHS].sort((a, b) => a - b).find((a) => a >= w) ?? 3840;
  const one = up(cssWidth);
  const two = up(cssWidth * 2);
  return {
    src: resized(url, two, quality),
    srcSet: `${resized(url, one, quality)} 1x, ${resized(url, two, quality)} 2x`,
  };
}
