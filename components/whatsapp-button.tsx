"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { isTawkHidden } from "@/lib/tawk-visibility";

/**
 * Floating "chat on WhatsApp" button.
 *
 * It is a <button>, not a link, and the page carries no number: a crawler sees a
 * button and nothing to follow. A click posts the render-time token to /api/wa,
 * which answers with the wa.me URL (see that route for what it refuses).
 *
 * Text arrives as props because this renders beside the locale provider, not
 * inside it (app/layout.tsx → DeferredScripts).
 */

export type WhatsappButtonText = {
  label: string;
  stale: string;
  rate: string;
  failed: string;
};

/**
 * @param token     Signed at render time by issueClickToken — the only thing /api/wa accepts.
 * @param side      "left" when the Tawk launcher already owns the bottom-right corner.
 * @param fullscreenHome Same meaning as for TawkChat: this template's homepage owns the bottom edge.
 */
export function WhatsappButton({
  token,
  side,
  fullscreenHome = false,
  text,
}: {
  token: string;
  side: "left" | "right";
  fullscreenHome?: boolean;
  text: WhatsappButtonText;
}) {
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(""), 5000);
    return () => window.clearTimeout(id);
  }, [error]);

  // The same surfaces the live chat stays off: the panel, product previews, a
  // full-viewport homepage.
  if (!token || isTawkHidden(pathname, fullscreenHome)) return null;

  // Checkout has its own floating CTA bar along the bottom edge; sit above it.
  const onCheckout = !!pathname?.startsWith("/checkout/");
  const bottom = onCheckout
    ? "bottom-[10rem] md:bottom-24"
    : "bottom-[5.5rem] md:bottom-6";

  async function reveal(): Promise<Response> {
    return fetch("/api/wa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ t: token }),
      cache: "no-store",
      credentials: "same-origin",
    });
  }

  async function onClick() {
    if (busy) return;
    setBusy(true);
    setError("");
    // A phone hands wa.me to the WhatsApp app, so the same tab is right there.
    // On a desktop a new tab keeps the store open — and it has to be opened NOW,
    // inside the click, or the popup blocker eats it once we await the fetch.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const tab = touch ? null : window.open("", "_blank");
    try {
      let res = await reveal();
      if (res.status === 425) {
        // Clicked within a second of the page loading: the token is not yet old
        // enough. Wait it out once instead of bothering the visitor.
        await new Promise((r) => window.setTimeout(r, 1100));
        res = await reveal();
      }
      const data = (await res.json().catch(() => null)) as { url?: string } | null;
      if (res.ok && data?.url?.startsWith("https://wa.me/")) {
        if (tab) {
          tab.opener = null;
          tab.location.href = data.url;
        } else {
          window.location.href = data.url;
        }
        return;
      }
      tab?.close();
      setError(res.status === 409 ? text.stale : res.status === 429 ? text.rate : text.failed);
    } catch {
      tab?.close();
      setError(text.failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`fixed z-40 ${bottom} ${side === "left" ? "left-4" : "right-4"} flex flex-col ${
        side === "left" ? "items-start" : "items-end"
      } gap-2 print:hidden`}
    >
      {error && (
        <p
          role="status"
          className="max-w-[16rem] rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs text-foreground shadow-lg"
        >
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        aria-label={text.label}
        title={text.label}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:opacity-70 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#25D366]/40"
      >
        {busy ? (
          <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        ) : (
          <WhatsAppIcon className="h-7 w-7" />
        )}
      </button>
    </div>
  );
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 004.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0012.04 2zm0 18.15h-.01a8.2 8.2 0 01-4.18-1.14l-.3-.18-3.11.82.83-3.04-.2-.31a8.23 8.23 0 01-1.26-4.37c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.19 8.19 0 012.41 5.83c0 4.55-3.7 8.25-8.24 8.25zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.01-.38.11-.51.11-.11.25-.29.37-.43.13-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.42-.14-.01-.31-.01-.48-.01a.92.92 0 00-.66.31c-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.14-1.18-.06-.11-.22-.17-.47-.29z" />
    </svg>
  );
}
