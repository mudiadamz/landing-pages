
/* Brand marks: glyph and colour per network, keyed by the same id the settings
   use. Deliberately NOT data — the mark belongs to the network, so no storefront
   can point the Instagram icon at YouTube. Only the address is editable.
   `brand` is the network's colour; `brandDark` the value for dark mode, where
   the two black marks would otherwise disappear. */
export const SOCIAL_LINKS = [
  {
    key: "threads" as const,
    name: "Threads",
    brand: "#000000",
    brandDark: "#ffffff",
    label: "Threads",
    href: "https://www.threads.com/adm.uiux",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M18.263 11.097c-.03-3.486-1.92-5.586-5.111-5.586-2.13 0-3.922.963-4.863 2.499l2.062 1.438c.535-.843 1.272-1.543 2.628-1.543 1.528 0 2.318.85 2.544 2.431a15 15 0 0 0-2.236-.173c-4.125 0-6.068 1.867-6.068 4.336s1.943 3.99 4.804 3.99c3.139 0 5.013-2.115 5.781-4.735.798.361 1.348 1.204 1.348 2.47 0 3.387-3.907 5.232-7.22 5.232-4.885 0-8.077-3.207-8.077-8.424 0-6.392 4.223-10.487 9.9-10.487 3.808 0 5.69 1.671 6.97 3.914l2.108-1.475C21.44 2.078 18.331 0 13.663 0 6.227 0 1.168 5.277 1.168 12.934c0 7 4.953 11.066 10.856 11.066 4.878 0 9.809-2.846 9.809-7.716 0-2.545-1.46-4.231-3.569-5.187m-6.33 4.855c-1.077 0-2.026-.512-2.026-1.453 0-1.483 1.822-1.934 3.606-1.934.678 0 1.34.045 1.927.173-.422 1.927-1.671 3.215-3.508 3.214Z" />
      </svg>
    ),
  },
  {
    key: "tiktok" as const,
    name: "TikTok",
    brand: "#000000",
    brandDark: "#ffffff",
    label: "TikTok",
    href: "https://tiktok.com/@adm.uiux",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
      </svg>
    ),
  },
  {
    key: "instagram" as const,
    name: "Instagram",
    brand: "#e4405f",
    brandDark: "#f56040",
    label: "Instagram",
    href: "https://instagram.com/adm.uiux",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
      </svg>
    ),
  },
  {
    key: "youtube" as const,
    name: "YouTube",
    brand: "#ff0000",
    brandDark: "#ff4444",
    label: "YouTube",
    href: "https://youtube.com/@admuiux",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    ),
  },
] as const;

export type SocialLink = (typeof SOCIAL_LINKS)[number];

type Props = {
  className?: string;
  variant?: "row" | "stack";
  /** Per-network addresses from site settings; omitted = the shipped defaults. */
  urls?: Partial<Record<SocialLink["key"], string>>;
  /** The list's accessible name. A prop, not a t() call: SOCIAL_LINKS below is
      imported by client components, so this module must stay free of
      next/headers. */
  label?: string;
};

export function SocialLinks({ className = "", variant = "row", urls, label }: Props) {
  const isStack = variant === "stack";
  // A network with no address is not shown — that is how a storefront without a
  // TikTok stops displaying a TikTok icon.
  const shown = SOCIAL_LINKS.map((l) => ({ ...l, href: urls?.[l.key] ?? l.href })).filter(
    (l) => !!l.href,
  );
  return (
    <ul
      className={`flex flex-wrap gap-3 ${isStack ? "flex-col" : "flex-row"} ${className}`}
      aria-label={label}
    >
      {shown.map(({ name, label, href, icon, brand, brandDark }) => (
        <li key={name}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2.5 text-sm text-[var(--muted)] hover:text-[var(--primary)] active:scale-[0.98] active:opacity-80 transition-all duration-150"
            aria-label={`${name}: ${href}`}
          >
            <span
              style={{ "--sc": brand, "--sc-dark": brandDark } as React.CSSProperties}
              className="flex items-center justify-center w-9 h-9 rounded-lg bg-[var(--accent-subtle)] text-[var(--sc)] shrink-0 dark:text-[var(--sc-dark)]"
            >
              {icon}
            </span>
            <span className="truncate">{label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
