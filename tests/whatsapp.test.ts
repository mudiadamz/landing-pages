import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  buildWhatsappUrl,
  normalizeWhatsappMessage,
  normalizeWhatsappPhone,
} from "@/lib/whatsapp-config";
import {
  CLICK_MAX_AGE_MS,
  CLICK_MIN_AGE_MS,
  issueClickToken,
  openPhone,
  sealPhone,
  verifyClickToken,
} from "@/lib/whatsapp-secret";
import {
  WHATSAPP_REVEAL_LIMIT,
  WHATSAPP_REVEAL_WINDOW_MS,
  allowWhatsappReveal,
  resetWhatsappRate,
} from "@/lib/whatsapp-rate";
import { normalizeStoredWhatsapp } from "@/lib/whatsapp-store";

/**
 * The button exists to put a number in front of people without putting it in
 * front of crawlers. These pin the three things that keep it that way: the
 * stored value is not the number, the number only comes back for a token we
 * signed for that storefront, and one address cannot loop on it.
 */

describe("normalizeWhatsappPhone", () => {
  it("rewrites the local shapes Indonesian admins actually type", () => {
    expect(normalizeWhatsappPhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeWhatsappPhone("812 3456 7890")).toBe("6281234567890");
    expect(normalizeWhatsappPhone("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizeWhatsappPhone("6281234567890")).toBe("6281234567890");
  });

  it("leaves an explicit international number alone", () => {
    expect(normalizeWhatsappPhone("+65 9123 4567")).toBe("6591234567");
    expect(normalizeWhatsappPhone("0065 9123 4567")).toBe("6591234567");
  });

  it("refuses what is not a phone number", () => {
    expect(normalizeWhatsappPhone("")).toBe("");
    expect(normalizeWhatsappPhone("12345")).toBe("");
    expect(normalizeWhatsappPhone("+0 812 3456 7890")).toBe("");
    expect(normalizeWhatsappPhone("1234567890123456")).toBe("");
    expect(normalizeWhatsappPhone(42)).toBe("");
  });
});

describe("buildWhatsappUrl", () => {
  it("encodes the opener into the link", () => {
    expect(buildWhatsappUrl("6281234567890", "Halo & salam")).toBe(
      "https://wa.me/6281234567890?text=Halo%20%26%20salam",
    );
    expect(buildWhatsappUrl("6281234567890", "")).toBe("https://wa.me/6281234567890");
  });

  it("caps and cleans the message", () => {
    expect(normalizeWhatsappMessage("a\u0000b   c")).toBe("ab c");
    expect(normalizeWhatsappMessage("x".repeat(1000))).toHaveLength(300);
  });
});

describe("sealed number", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.WHATSAPP_CONTACT_SECRET = "test-secret-one";
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("is not the number, and opens back to it", () => {
    const sealed = sealPhone("6281234567890")!;
    expect(sealed).not.toContain("6281234567890");
    expect(sealed).not.toContain("81234567890");
    expect(openPhone(sealed)).toBe("6281234567890");
  });

  it("differs every time, so two sites with one number do not match", () => {
    expect(sealPhone("6281234567890")).not.toBe(sealPhone("6281234567890"));
  });

  it("does not open under another key, or when tampered with", () => {
    const sealed = sealPhone("6281234567890")!;
    const flipped = sealed.slice(0, -2) + (sealed.endsWith("A") ? "BB" : "AA");
    expect(openPhone(flipped)).toBe("");
    process.env.WHATSAPP_CONTACT_SECRET = "test-secret-two";
    expect(openPhone(sealed)).toBe("");
  });

  it("refuses to seal without a server secret, rather than store it in the clear", () => {
    delete process.env.WHATSAPP_CONTACT_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(sealPhone("6281234567890")).toBeNull();
  });

  it("survives the trip through the settings row", () => {
    const sealed = sealPhone("6281234567890")!;
    const row = normalizeStoredWhatsapp(JSON.parse(JSON.stringify({ phone: sealed, message: "Hai" })));
    expect(openPhone(row.phone)).toBe("6281234567890");
    expect(openPhone(normalizeStoredWhatsapp({ phone: "6281234567890" }).phone)).toBe("");
  });
});

describe("click token", () => {
  const saved = { ...process.env };
  const T0 = 1_800_000_000_000;
  beforeEach(() => {
    process.env.WHATSAPP_CONTACT_SECRET = "test-secret-one";
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("opens for the storefront it was issued for, once a person could have clicked", () => {
    const tok = issueClickToken("site-a", T0);
    expect(verifyClickToken(tok, "site-a", T0 + CLICK_MIN_AGE_MS + 1)).toBe("ok");
    expect(verifyClickToken(tok, "site-a", T0 + 10)).toBe("too_fast");
    expect(verifyClickToken(tok, "site-a", T0 + CLICK_MAX_AGE_MS + 1)).toBe("stale");
  });

  it("opens nothing on another storefront", () => {
    const tok = issueClickToken("site-a", T0);
    expect(verifyClickToken(tok, "site-b", T0 + 5_000)).toBe("invalid");
  });

  it("rejects forged and missing tokens", () => {
    expect(verifyClickToken(undefined, "site-a", T0)).toBe("invalid");
    expect(verifyClickToken("abc", "site-a", T0)).toBe("invalid");
    const [issued] = issueClickToken("site-a", T0).split(".");
    expect(verifyClickToken(`${issued}.AAAA`, "site-a", T0 + 5_000)).toBe("invalid");
    // A later stamp cannot be grafted onto an earlier signature.
    const sig = issueClickToken("site-a", T0).split(".")[1];
    expect(verifyClickToken(`${(T0 - 60_000).toString(36)}.${sig}`, "site-a", T0 + 5_000)).toBe("invalid");
  });
});

describe("reveal rate limit", () => {
  beforeEach(() => resetWhatsappRate());

  it("lets a person through and stops a loop", () => {
    const t = 1_000_000;
    for (let i = 0; i < WHATSAPP_REVEAL_LIMIT; i++) {
      expect(allowWhatsappReveal("203.0.113.9", t + i)).toBe(true);
    }
    expect(allowWhatsappReveal("203.0.113.9", t + 100)).toBe(false);
    // Another address is unaffected.
    expect(allowWhatsappReveal("198.51.100.7", t + 100)).toBe(true);
    // And the window does pass.
    expect(allowWhatsappReveal("203.0.113.9", t + WHATSAPP_REVEAL_WINDOW_MS + 200)).toBe(true);
  });
});
