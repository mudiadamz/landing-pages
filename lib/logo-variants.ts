/**
 * "Smart logo": one upload, a logo that reads on both themes (2026-12-05).
 *
 * A logo is drawn for ONE background. Black ink on transparency vanishes on the
 * dark theme; a white wordmark vanishes on the light one. So on upload the
 * pixels are measured, and when a share of the visible ink would disappear on
 * one theme, a variant is made for that theme by recolouring ONLY the ink that
 * fails there:
 *
 *   - grey/black/white ink (low saturation) becomes the opposite neutral — the
 *     common "coloured icon + black wordmark" logo keeps its icon and gets a
 *     white wordmark;
 *   - coloured ink keeps its hue and saturation and only moves in lightness,
 *     just far enough to read (navy → a lighter blue, never orange). The brand
 *     colour stays the brand colour.
 *
 * A logo with its own background (a JPEG, a badge) reads everywhere and gets no
 * variant. Pure: it works on raw RGBA, so it is tested without images
 * (tests/logo-variants.test.ts); sharp does the decoding in lib/actions/sites.ts.
 */

export type Rgba = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };

/** Which theme the variant is FOR, or none needed. */
export type LogoPlan =
  | { variant: "none"; reason: "opaque" | "reads-on-both" | "empty" }
  | { variant: "dark" | "light"; failingShare: number };

/** The surfaces the logo actually sits on (app/globals.css, warm neutrals). */
const LIGHT_BG = luminance(248, 246, 242);
const DARK_BG = luminance(35, 35, 31);

/** Below this a piece of ink is hard to see. Lower than 4.5 on purpose: a logo is
    large, bold artwork, not body text, and a stricter bar would recolour brand
    colours that read perfectly well. */
const READABLE = 2.5;
/** What a recoloured pixel is pushed to — a little past the bar, so edges hold. */
const TARGET = 3.2;
/** Share of the ink that has to fail before a variant is worth making. */
const FAILING_SHARE = 0.25;

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(l1: number, l2: number): number {
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/** Decide whether this logo needs a variant, and for which theme. */
export function planLogoVariant({ data, width, height }: Rgba): LogoPlan {
  const total = width * height;
  let transparent = 0;
  let ink = 0;
  let badOnDark = 0;
  let badOnLight = 0;
  for (let i = 0; i < total; i++) {
    const a = data[i * 4 + 3];
    if (a < 16) {
      transparent++;
      continue;
    }
    if (a < 64) continue; // anti-aliased fringe: too faint to judge by
    const w = a / 255;
    const l = luminance(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    ink += w;
    if (contrast(l, DARK_BG) < READABLE) badOnDark += w;
    if (contrast(l, LIGHT_BG) < READABLE) badOnLight += w;
  }
  // Practically no transparency: the logo brings its own background.
  if (transparent / total < 0.03) return { variant: "none", reason: "opaque" };
  if (ink === 0) return { variant: "none", reason: "empty" };
  const dark = badOnDark / ink;
  const light = badOnLight / ink;
  if (dark >= FAILING_SHARE && dark >= light) return { variant: "dark", failingShare: dark };
  if (light >= FAILING_SHARE) return { variant: "light", failingShare: light };
  return { variant: "none", reason: "reads-on-both" };
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)].map((v) => Math.round(v * 255)) as [
    number,
    number,
    number,
  ];
}

/**
 * The logo recoloured to read on `theme`'s background. Alpha is never touched,
 * so the shape, the anti-aliasing and the transparency are exactly the original.
 */
export function recolorForTheme({ data, width, height }: Rgba, theme: "dark" | "light"): Rgba {
  const bg = theme === "dark" ? DARK_BG : LIGHT_BG;
  const out = new Uint8ClampedArray(data);
  const neutral: [number, number, number] = theme === "dark" ? [242, 241, 238] : [30, 30, 27];
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (out[o + 3] === 0) continue;
    const r = out[o], g = out[o + 1], b = out[o + 2];
    if (contrast(luminance(r, g, b), bg) >= READABLE) continue;
    const [h, s, l] = rgbToHsl(r, g, b);
    let rgb: [number, number, number];
    if (s < 0.2) {
      rgb = neutral;
    } else {
      // Move lightness toward the readable side until it clears the bar —
      // a binary search, since contrast is monotone in lightness here.
      let lo = theme === "dark" ? l : 0;
      let hi = theme === "dark" ? 1 : l;
      for (let k = 0; k < 18; k++) {
        const mid = (lo + hi) / 2;
        const c = contrast(luminance(...hslToRgb(h, s, mid)), bg);
        if (theme === "dark") {
          if (c >= TARGET) hi = mid;
          else lo = mid;
        } else if (c >= TARGET) lo = mid;
        else hi = mid;
      }
      rgb = hslToRgb(h, s, theme === "dark" ? hi : lo);
    }
    out[o] = rgb[0];
    out[o + 1] = rgb[1];
    out[o + 2] = rgb[2];
  }
  return { data: out, width, height };
}
