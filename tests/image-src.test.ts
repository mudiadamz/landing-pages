import { describe, expect, it } from "vitest";
import { fixedImage, resizable, responsiveImage } from "@/lib/image-src";

/**
 * lib/image-src.ts: which addresses go through /_next/image. Getting it wrong
 * either way is visible: a host the resizer refuses turns into a broken image,
 * and a missed Supabase upload ships at full size.
 */
const SUPA = "https://uxizlsoggphacyvtshub.supabase.co/storage/v1/object/public/landing-assets/a/b.webp";

describe("resizable", () => {
  it("allows Supabase Storage and this site's own files", () => {
    expect(resizable(SUPA)).toBe(true);
    expect(resizable("/pas_foto.png")).toBe(true);
  });
  it("refuses other hosts, plain http, protocol-relative and junk", () => {
    expect(resizable("https://example.com/a.jpg")).toBe(false);
    expect(resizable("http://x.supabase.co/a.jpg")).toBe(false);
    expect(resizable("//evil.com/a.jpg")).toBe(false);
    expect(resizable("https://supabase.co.evil.com/a.jpg")).toBe(false);
    expect(resizable("not a url")).toBe(false);
  });
});

describe("responsiveImage", () => {
  it("builds a w-descriptor srcSet, largest width as src", () => {
    const r = responsiveImage(SUPA, [1200, 640]);
    expect(r.src).toBe(`/_next/image?url=${encodeURIComponent(SUPA)}&w=1200&q=75`);
    expect(r.srcSet).toBe(
      `/_next/image?url=${encodeURIComponent(SUPA)}&w=640&q=75 640w, /_next/image?url=${encodeURIComponent(SUPA)}&w=1200&q=75 1200w`,
    );
  });
  it("leaves an address the resizer cannot fetch untouched", () => {
    expect(responsiveImage("https://example.com/a.jpg", [640])).toEqual({ src: "https://example.com/a.jpg" });
    expect(responsiveImage("", [640])).toEqual({ src: "" });
  });
  it("refuses a width Next would answer 400 for", () => {
    expect(() => responsiveImage(SUPA, [700])).toThrow();
  });
});

describe("fixedImage", () => {
  it("rounds 1x and 2x up to allowed widths", () => {
    const r = fixedImage("/pas_foto.png", 112);
    expect(r.srcSet).toBe("/_next/image?url=%2Fpas_foto.png&w=128&q=75 1x, /_next/image?url=%2Fpas_foto.png&w=256&q=75 2x");
    expect(r.src).toBe("/_next/image?url=%2Fpas_foto.png&w=256&q=75");
  });
});
