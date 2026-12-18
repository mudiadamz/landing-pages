import { useId } from "react";
import type { Locale } from "@/lib/i18n";

/**
 * A language's flag as a circle, drawn — not the emoji.
 *
 * Windows renders regional-indicator pairs ("🇮🇩") as two letters, so an emoji
 * flag is only a flag on some visitors' screens. These are SVG, the same
 * everywhere. A faint ring keeps the white half of a flag visible on a white
 * page. Ids come from useId: two flags on one page must not share a clipPath.
 */
export function RoundFlag({ locale, className = "h-6 w-6" }: { locale: Locale; className?: string }) {
  const id = useId();
  const clip = `${id}-c`;
  return (
    <span className={`inline-flex shrink-0 overflow-hidden rounded-full ring-1 ring-black/10 dark:ring-white/20 ${className}`}>
      {locale === "en" ? (
        // Union Jack, cropped to its centre square (viewBox 15..45 of 60x30).
        <svg viewBox="15 0 30 30" className="h-full w-full" aria-hidden>
          <defs>
            <clipPath id={`${clip}-t`}>
              <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
            </clipPath>
          </defs>
          <rect x="0" y="0" width="60" height="30" fill="#012169" />
          <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
          <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="4" clipPath={`url(#${clip}-t)`} />
          <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
          <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
        </svg>
      ) : (
        // Sang Merah Putih: red over white.
        <svg viewBox="0 0 30 30" className="h-full w-full" aria-hidden>
          <rect x="0" y="0" width="30" height="15" fill="#E70011" />
          <rect x="0" y="15" width="30" height="15" fill="#fff" />
        </svg>
      )}
    </span>
  );
}
