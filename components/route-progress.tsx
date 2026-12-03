"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { useCallback, useEffect, useRef, useState } from "react";

const EVENT_NAME = "next-route-progress-start";
/** Shown at least this long, so a fast navigation reads as a blink, not a glitch. */
const MIN_VISIBLE_MS = 350;
/** Never loop forever: a navigation that never lands (offline, an aborted
    request) would otherwise leave the bar running on a page that is done. */
const SAFETY_MS = 15000;

function isSameOrigin(href: string): boolean {
  if (href.startsWith("/")) return true;
  try {
    return new URL(href).origin === (typeof window !== "undefined" ? window.location.origin : "");
  } catch {
    return false;
  }
}

/**
 * The bar across the top of the window while a page loads.
 *
 * Material Design's INDETERMINATE linear progress (2026-12-03) — the looping
 * two-bar sweep Google's own sign-in shows. It replaced a bar that jumped to
 * 25%, stopped, and jumped to 100%: a fake percentage that stood still exactly
 * while the visitor was waiting, which read as "stuck". A navigation's duration
 * is unknown, and indeterminate is M3's answer for unknown durations.
 *
 * The animation itself is CSS (app/globals.css → .md-linear-progress).
 */
export function RouteProgress() {
  const t = useT();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const startedRef = useRef(false);
  const startTimeRef = useRef(0);
  const safetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 1) Start on a link click or a NAVIGATING form submit (capture phase, so it
  //    shows before the router does anything).
  useEffect(() => {
    function startProgress() {
      window.dispatchEvent(new CustomEvent(EVENT_NAME));
    }
    function getPathFromHref(href: string): string {
      const path = href.startsWith("/") ? href : new URL(href, window.location.origin).pathname;
      return path.split("?")[0].split("#")[0] || "/";
    }
    function getSearchFromHref(href: string): string {
      if (!href.includes("?")) return "";
      return href.split("?")[1]?.split("#")[0] ?? "";
    }
    function handleClick(e: MouseEvent) {
      const target = (e.target as Element).closest("a");
      if (!target || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const href = target.getAttribute("href");
      if (!href || href.startsWith("#") || target.target === "_blank" || target.hasAttribute("download")) return;
      if (!isSameOrigin(href)) return;
      const targetPath = getPathFromHref(href);
      const targetSearch = getSearchFromHref(href);
      const currentSearch = window.location.search.slice(1);
      if (pathname && targetPath === pathname && targetSearch === currentSearch) return;
      startProgress();
    }
    function handleSubmit(e: SubmitEvent) {
      // Only forms that load a page. A server-action form (React gives it a
      // `javascript:` action) saves in place and never navigates — starting
      // the bar there would leave it looping on a page that is already done.
      const form = e.target as HTMLFormElement | null;
      const action = form?.getAttribute("action");
      if (!action || action.startsWith("javascript:")) return;
      startProgress();
    }
    document.addEventListener("click", handleClick, true);
    document.addEventListener("submit", handleSubmit, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      document.removeEventListener("submit", handleSubmit, true);
    };
  }, [pathname]);

  const finish = useCallback(() => {
    if (safetyRef.current) clearTimeout(safetyRef.current);
    setLeaving(true);
    setTimeout(() => {
      setVisible(false);
      setLeaving(false);
      startedRef.current = false;
    }, 200);
  }, []);

  // 2) On "start": show the looping bar.
  useEffect(() => {
    function onStart() {
      startedRef.current = true;
      startTimeRef.current = Date.now();
      setLeaving(false);
      setVisible(true);
      if (safetyRef.current) clearTimeout(safetyRef.current);
      safetyRef.current = setTimeout(finish, SAFETY_MS);
    }
    window.addEventListener(EVENT_NAME, onStart);
    return () => window.removeEventListener(EVENT_NAME, onStart);
  }, [finish]);

  // 3) The new page (or new query) is here: fade out, after the minimum time.
  useEffect(() => {
    if (!pathname || !startedRef.current) return;
    const wait = Math.max(0, MIN_VISIBLE_MS - (Date.now() - startTimeRef.current));
    const timer = setTimeout(finish, wait);
    return () => clearTimeout(timer);
  }, [pathname, searchParams, finish]);

  if (!visible) return null;

  return (
    <div
      className={`md-linear-progress transition-opacity duration-200 ${leaving ? "opacity-0" : "opacity-100"}`}
      role="progressbar"
      aria-label={t("home.loadingPage")}
      aria-busy={!leaving}
    />
  );
}
