import { describe, expect, it } from "vitest";
import { contrast, luminance, planLogoVariant, recolorForTheme, type Rgba } from "@/lib/logo-variants";

/** A w×h image: every pixel from `paint(x, y)` → [r, g, b, a]. */
function image(w: number, h: number, paint: (x: number, y: number) => [number, number, number, number]): Rgba {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data.set(paint(x, y), (y * w + x) * 4);
  return { data, width: w, height: h };
}
const CLEAR: [number, number, number, number] = [0, 0, 0, 0];
const px = (img: Rgba, x: number, y: number) => Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));
const DARK_BG = luminance(35, 35, 31);
const LIGHT_BG = luminance(248, 246, 242);

describe("planLogoVariant", () => {
  it("black wordmark on transparency → needs a DARK-mode variant", () => {
    const logo = image(20, 10, (x) => (x < 10 ? [10, 10, 10, 255] : CLEAR));
    expect(planLogoVariant(logo)).toMatchObject({ variant: "dark" });
  });

  it("white wordmark on transparency → needs a LIGHT-mode variant", () => {
    const logo = image(20, 10, (x) => (x < 10 ? [255, 255, 255, 255] : CLEAR));
    expect(planLogoVariant(logo)).toMatchObject({ variant: "light" });
  });

  it("a mid-tone brand colour reads on both → no variant", () => {
    const logo = image(20, 10, (x) => (x < 10 ? [230, 90, 40, 255] : CLEAR)); // orange
    expect(planLogoVariant(logo)).toEqual({ variant: "none", reason: "reads-on-both" });
  });

  it("a logo with its own background (no transparency) → no variant", () => {
    const logo = image(20, 10, () => [0, 0, 0, 255]);
    expect(planLogoVariant(logo)).toEqual({ variant: "none", reason: "opaque" });
  });

  it("a small dark detail on a coloured logo is not worth a variant", () => {
    // 90% orange icon, 10% black dot.
    const logo = image(20, 10, (x, y) => (x >= 10 ? CLEAR : x === 0 && y < 10 ? [0, 0, 0, 255] : [230, 90, 40, 255]));
    expect(planLogoVariant(logo).variant).toBe("none");
  });
});

describe("recolorForTheme", () => {
  it("black ink becomes near-white for dark mode; transparency untouched", () => {
    const logo = image(4, 1, (x) => (x < 2 ? [5, 5, 5, 255] : CLEAR));
    const out = recolorForTheme(logo, "dark");
    expect(px(out, 0, 0)).toEqual([242, 241, 238, 255]);
    expect(px(out, 3, 0)).toEqual([0, 0, 0, 0]);
  });

  it("keeps a colour that already reads, recolours only the failing ink", () => {
    // Orange icon (reads on dark) + black text (does not).
    const logo = image(2, 1, (x) => (x === 0 ? [230, 90, 40, 255] : [0, 0, 0, 255]));
    const out = recolorForTheme(logo, "dark");
    expect(px(out, 0, 0)).toEqual([230, 90, 40, 255]);
    expect(px(out, 1, 0)).toEqual([242, 241, 238, 255]);
  });

  it("navy stays blue but lightens until it reads on the dark surface", () => {
    const out = recolorForTheme(image(1, 1, () => [20, 30, 90, 255]), "dark");
    const [r, g, b, a] = px(out, 0, 0);
    expect(a).toBe(255);
    expect(b).toBeGreaterThan(r); // still blue
    expect(b).toBeGreaterThan(g);
    expect(contrast(luminance(r, g, b), DARK_BG)).toBeGreaterThanOrEqual(3);
  });

  it("white ink becomes near-black for light mode; pastel yellow darkens but stays yellow", () => {
    const logo = image(2, 1, (x) => (x === 0 ? [255, 255, 255, 255] : [250, 235, 120, 255]));
    const out = recolorForTheme(logo, "light");
    expect(px(out, 0, 0)).toEqual([30, 30, 27, 255]);
    const [r, g, b] = px(out, 1, 0);
    expect(r).toBeGreaterThan(b); // still a yellow-ish hue
    expect(contrast(luminance(r, g, b), LIGHT_BG)).toBeGreaterThanOrEqual(3);
  });

  it("preserves anti-aliased edges: alpha is never changed", () => {
    const out = recolorForTheme(image(1, 1, () => [0, 0, 0, 120]), "dark");
    expect(px(out, 0, 0)[3]).toBe(120);
  });
});
