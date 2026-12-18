"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, LOCALE_OPTIONS } from "@/lib/i18n/locales";
import type { Locale } from "@/lib/i18n";
import { RoundFlag } from "@/components/round-flag";

/**
 * Outside the component on purpose: writing document.cookie is a mutation of
 * something React does not own, and the compiler's immutability rule rejects it
 * in component scope. It is also simply not component logic.
 *
 * Lax, not Strict: arriving from an external link — which is how a link-in-bio
 * page is reached — must not reset the visitor's language.
 */
function remember(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}

/**
 * The language control: a dropdown showing a flag and a three-letter code.
 *
 * Both marks, not either. A flag alone is ambiguous — plenty of languages are
 * spoken in several countries — and a bare code is unreadable at a glance.
 * Windows renders regional-indicator pairs as letters rather than a flag, which
 * is a second reason the code sits beside it rather than behind a tooltip.
 *
 * A native <select>, not a custom menu: one tap on a phone, the platform's own
 * picker, keyboard and screen-reader support for free, and no way to leave it
 * hanging open across a route change. The collapsed control shows only the
 * current language, which is the point of a dropdown in a footer and a sidebar —
 * a row of buttons grows with every language added.
 *
 * Picking a language writes a cookie and calls `router.refresh()`, which re-runs
 * the server render with the new cookie. The strings are chosen on the server,
 * so there is nothing on the client to re-translate. The same cookie drives the
 * storefront and the panel, which is why switching in one changes the other.
 *
 * Cookie rather than a URL segment: the choice has to survive every route, and
 * putting it in the path would fork every link, canonical tag and share of the
 * site into two addresses for one page.
 */
export function LanguageSwitcher({
  current,
  label,
  className = "",
}: {
  current: Locale;
  /** Accessible name, translated by the caller — the caller knows the locale. */
  label: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const shown = LOCALE_OPTIONS.find((o) => o.key === current) ?? LOCALE_OPTIONS[0];

  function pick(next: string) {
    if (next === current) return;
    remember(next as Locale);
    startTransition(() => router.refresh());
  }

  return (
    <span
      className={`relative inline-flex items-center rounded-lg border border-[var(--border)] text-[0.6875rem] font-semibold leading-none tracking-wide transition-colors focus-within:ring-2 focus-within:ring-[var(--ring)] hover:bg-[var(--accent-subtle)] ${className}`}
    >
      {/* Transparent and stretched over the whole control. The native select
          draws its own arrow, padding and font on every platform; the visible
          face below is ours, and this stays the REAL control rather than a
          decoration with a click handler bolted onto it. */}
      <select
        value={current}
        onChange={(e) => pick(e.target.value)}
        disabled={pending}
        aria-label={label}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
      >
        {LOCALE_OPTIONS.map((o) => (
          // The native name, in its own language: someone who cannot read the
          // current language still has to identify their own in the list.
          <option key={o.key} value={o.key}>
            {o.flag} {o.code} — {o.native}
          </option>
        ))}
      </select>

      <span aria-hidden className={`flex items-center gap-1.5 px-2 py-1 ${pending ? "opacity-50" : ""}`}>
        <span className="text-[0.8125rem] leading-none">{shown.flag}</span>
        {shown.code}
        <ChevronIcon className="h-3 w-3 opacity-60" />
      </span>
    </span>
  );
}

/**
 * The same choice as a round flag that opens a small menu — for the bare icon
 * row above the link-in-bio card, where a bordered "🇮🇩 IND ▾" box would be the
 * only boxed control among plain glyphs.
 *
 * A custom menu here, not the hidden native <select>: the native list can only
 * hold text, and its emoji flags turn into letters on Windows. The menu shows
 * each language's drawn flag and its own name. Closes on a pick, Escape, or a
 * tap outside; arrow keys move between the options.
 */
export function LanguageFlagMenu({ current, label }: { current: Locale; label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    // The checked option takes focus, so the keyboard starts where the user is.
    root.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function pick(next: Locale) {
    setOpen(false);
    if (next === current) return;
    remember(next);
    startTransition(() => router.refresh());
  }

  function onMenuKey(e: React.KeyboardEvent<HTMLUListElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
    const at = items.indexOf(document.activeElement as HTMLElement);
    const step = e.key === "ArrowDown" ? 1 : -1;
    items[(at + step + items.length) % items.length]?.focus();
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={pending}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={`flex h-9 w-9 items-center justify-center rounded-full transition-all duration-150 hover:bg-[var(--accent-subtle)] active:scale-[0.95] ${pending ? "opacity-50" : ""}`}
      >
        <RoundFlag locale={current} className="h-6 w-6" />
      </button>

      {open && (
        <ul
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className="absolute right-0 top-full z-50 mt-1.5 min-w-48 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] py-1 shadow-lg"
        >
          {LOCALE_OPTIONS.map((o) => {
            const on = o.key === current;
            return (
              <li key={o.key} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => pick(o.key)}
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-[var(--accent-subtle)] focus:bg-[var(--accent-subtle)] focus:outline-none ${on ? "font-semibold text-foreground" : "text-[var(--muted)]"}`}
                >
                  <RoundFlag locale={o.key} className="h-5 w-5" />
                  <span className="flex-1">{o.native}</span>
                  {on && <CheckIcon className="h-4 w-4 text-[var(--primary)]" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
    </svg>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
    </svg>
  );
}
