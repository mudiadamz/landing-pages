"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/core";

/**
 * The founder photo in its fire ring — and an easter egg.
 *
 * Every tap sends a shockwave and a burst of emoji sparks. The 3rd and 5th taps
 * in a row get a teasing bubble; the 7th unlocks "super mode" for a few seconds
 * (the ring goes rainbow and spins faster) with a joke, and each tap while it
 * lasts tells the next one. Taps more than WINDOW_MS apart start the count over.
 *
 * Reduced motion: no sparks, shockwave or rainbow (app/globals.css), but the
 * bubbles and jokes still come — the joke is the point, not the fireworks.
 */

const JOKES: MessageKey[] = ["egg.joke1", "egg.joke2", "egg.joke3", "egg.joke4", "egg.joke5"];
const SPARKS = ["🔥", "😂", "💻", "✨", "🤓", "🐛"];
const UNLOCK_AT = 7;
const WINDOW_MS = 1500;
const SUPER_MS = 8000;
const BUBBLE_MS = 4000;
const SPARK_MS = 900;

type Spark = { id: number; emoji: string; dx: number; dy: number; rot: number };

export function AvatarEgg({
  src,
  srcSet,
  alt,
}: {
  src: string;
  srcSet?: string;
  alt: string;
}) {
  const t = useT();
  const [bubble, setBubble] = useState<string | null>(null);
  const [superMode, setSuperMode] = useState(false);
  const [sparks, setSparks] = useState<Spark[]>([]);
  const [wave, setWave] = useState(0);

  const taps = useRef(0);
  const lastTap = useRef(0);
  const nextId = useRef(0);
  const joke = useRef(0);
  const superOn = useRef(false);
  const bubbleTimer = useRef<number | undefined>(undefined);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      clearTimeout(bubbleTimer.current);
    };
  }, []);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  function say(text: string) {
    setBubble(text);
    clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), BUBBLE_MS);
  }

  function nextJoke(): string {
    const key = JOKES[joke.current % JOKES.length];
    joke.current += 1;
    return t(key);
  }

  function burst() {
    const fresh: Spark[] = Array.from({ length: 6 }, (_, i) => {
      const angle = (i / 6) * Math.PI * 2 + Math.random() * 0.8;
      const distance = 70 + Math.random() * 40;
      return {
        id: nextId.current++,
        emoji: SPARKS[Math.floor(Math.random() * SPARKS.length)],
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance,
        rot: Math.random() * 120 - 60,
      };
    });
    setWave((w) => w + 1);
    setSparks((s) => [...s, ...fresh].slice(-30));
    const done = new Set(fresh.map((s) => s.id));
    later(() => setSparks((s) => s.filter((x) => !done.has(x.id))), SPARK_MS);
  }

  function tap() {
    const now = Date.now();
    taps.current = now - lastTap.current < WINDOW_MS ? taps.current + 1 : 1;
    lastTap.current = now;

    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) burst();

    if (superOn.current) {
      say(nextJoke());
    } else if (taps.current >= UNLOCK_AT) {
      taps.current = 0;
      superOn.current = true;
      setSuperMode(true);
      say(`${t("egg.unlocked")} ${nextJoke()}`);
      later(() => {
        superOn.current = false;
        setSuperMode(false);
      }, SUPER_MS);
    } else if (taps.current === 3) {
      say(t("egg.tap3"));
    } else if (taps.current === 5) {
      say(t("egg.tap5"));
    }
  }

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={tap}
        aria-label={alt}
        data-super={superMode || undefined}
        className="avatar-egg relative inline-flex cursor-pointer select-none rounded-full p-1 transition-transform duration-150 [-webkit-tap-highlight-color:transparent] active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--background)]"
      >
        <span aria-hidden className="avatar-fire-halo" />
        <span aria-hidden className="avatar-fire-glow" />
        <span aria-hidden className="avatar-fire-ring" />
        {/* Keyed so each tap remounts it and the ripple plays again. */}
        {wave > 0 && <span key={wave} aria-hidden className="avatar-egg-wave" />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          srcSet={srcSet}
          // The likely largest thing on a phone's first screen.
          fetchPriority="high"
          alt=""
          draggable={false}
          className="relative h-24 w-24 rounded-full object-cover ring-2 ring-[var(--background)] sm:h-28 sm:w-28"
        />
      </button>

      {sparks.map((s) => (
        <span
          key={s.id}
          aria-hidden
          className="avatar-egg-spark"
          style={
            { "--dx": `${s.dx}px`, "--dy": `${s.dy}px`, "--rot": `${s.rot}deg` } as React.CSSProperties
          }
        >
          {s.emoji}
        </span>
      ))}

      {/* Always mounted, so screen readers hear each new bubble. */}
      <span role="status" aria-live="polite" className="contents">
        {bubble && (
          <span
            key={bubble}
            className="avatar-egg-bubble absolute left-1/2 top-[calc(100%+12px)] z-30 w-max max-w-[260px] rounded-2xl bg-foreground px-3.5 py-2 text-center text-sm leading-snug text-background shadow-lg"
          >
            <span
              aria-hidden
              className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-foreground"
            />
            <span className="relative">{bubble}</span>
          </span>
        )}
      </span>
    </span>
  );
}
