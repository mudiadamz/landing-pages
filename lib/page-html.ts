/**
 * Clean the HTML a page editor produces.
 *
 * An admin authored it, and an admin can already inject site-wide JavaScript at
 * /panel/custom-js — so this is not a trust boundary against them. It is a
 * boundary against a stored mistake: a pasted widget, an ad snippet, a tracking
 * pixel copied out of somebody's email. Those become a script on every visitor's
 * page forever, and the editor gives no sign that they are there.
 *
 * Deliberately a blocklist of what executes rather than an allowlist of tags:
 * the point is to keep rich text rich — tables, headings, images, embeds people
 * paste from their own site — while removing the parts that run.
 */
const EXECUTABLE = /<\s*(script|iframe|object|embed|form|link|meta|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>|<\s*(script|iframe|object|embed|link|meta|base)\b[^>]*\/?>/gi;

/**
 * Inline style properties the THEME owns. Text copied from another page carries
 * that page's computed look as inline styles — paste from a chat app in dark
 * mode and every line arrives as `color: rgb(255, 255, 255)`, which then reads
 * as white-on-white on a light storefront (2026-12-05, the first blog post).
 * The editor has no colour or font tools, so these are never a choice the
 * author made; anything else in a style attribute (text-align, widths) stays.
 */
const THEMED_PROPS = /^(color|background|background-color|background-image|caret-color|font|font-family|font-size|line-height|-webkit-text-fill-color|-webkit-text-stroke-color)$/i;

function stripThemedStyles(html: string): string {
  return html.replace(/\sstyle\s*=\s*(["'])([\s\S]*?)\1/gi, (_m, quote: string, body: string) => {
    const kept = body
      .split(";")
      .map((decl) => decl.trim())
      .filter((decl) => {
        const prop = decl.split(":")[0]?.trim() ?? "";
        return decl.includes(":") && !THEMED_PROPS.test(prop);
      });
    return kept.length ? ` style=${quote}${kept.join("; ")}${quote}` : "";
  });
}

export function sanitizePageHtml(html: string): string {
  return stripThemedStyles(
    (html ?? "")
      .replace(EXECUTABLE, "")
      // Inline handlers: onclick=, onerror=, onload= …
      .replace(/\son[a-z]+\s*=\s*(".*?"|'.*?'|[^\s>]+)/gi, "")
      // javascript: in any attribute that takes a URL.
      .replace(/\s(href|src|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, ""),
  ).slice(0, 200_000);
}
