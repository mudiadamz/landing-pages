/**
 * Stand-in for `sharp` in the Cloudflare Workers build (next.config.ts aliases it
 * when BUILD_FOR_WORKERS=1).
 *
 * sharp is a native addon; workerd cannot load it, and leaving the import in
 * breaks the Worker bundle outright. Every caller already treats sharp as
 * optional and catches its failure:
 *   - /api/epub-asset, /api/epub-cover  serve the original image instead of a
 *                                        downscaled WebP;
 *   - logo upload (lib/actions/sites.ts) skips the auto-made dark/light variant.
 * So this throws on use, and those fallbacks run.
 */
export default function sharp() {
  throw new Error("sharp is not available on Cloudflare Workers");
}
