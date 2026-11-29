import { describe, expect, it } from "vitest";
import { normalize, scoreItem, searchItems } from "@/lib/panel-nav-search";

const menu = [
  { label: "Dashboard", group: "Utama" },
  { label: "Domain", group: "Toko", keywords: ["dns", "host", "subdomain", "ssl"] },
  { label: "Identitas situs", group: "Toko", keywords: ["logo", "nama toko", "favicon", "brand"] },
  { label: "Kategori", group: "Toko", keywords: ["category"] },
  { label: "Paket & harga", group: "Pengguna", keywords: ["plan", "langganan", "pricing"] },
  { label: "Email masuk", group: "Pesan", keywords: ["inbox", "resend"] },
  { label: "Kontak", group: "Pesan", keywords: ["contact", "formulir"] },
  { label: "Tracking", group: "Data & pemasaran", keywords: ["gtm", "pixel", "tawk"] },
  { label: "Konten situs", group: "Konten", keywords: ["homepage"] },
  { label: "Halaman legal", group: "Konten", keywords: ["privacy", "terms", "refund"] },
];
const labels = (q: string) => searchItems(q, menu).map((i) => i.label);

describe("panel menu search", () => {
  it("empty query = whole menu, in menu order", () => {
    expect(labels("")).toEqual(menu.map((m) => m.label));
    expect(labels("   ")).toEqual(menu.map((m) => m.label));
  });

  it("a word that starts the label ranks first", () => {
    expect(labels("dom")[0]).toBe("Domain");
    expect(labels("kat")[0]).toBe("Kategori");
  });

  it("keywords find what the label doesn't say", () => {
    expect(labels("dns")).toEqual(["Domain"]);
    expect(labels("logo")).toEqual(["Identitas situs"]);
    expect(labels("harga")).toEqual(["Paket & harga"]);
    expect(labels("pixel")).toEqual(["Tracking"]);
    expect(labels("privacy")).toEqual(["Halaman legal"]);
  });

  it("a group name lists that group", () => {
    expect(labels("pesan")).toEqual(["Email masuk", "Kontak"]);
  });

  it("every query word must match — two words narrow, not widen", () => {
    expect(labels("email masuk")).toEqual(["Email masuk"]);
    expect(labels("konten situs")[0]).toBe("Konten situs");
    expect(labels("logo dns")).toEqual([]);
  });

  it("tolerates one typo in words of four letters or more", () => {
    expect(labels("domian")).toContain("Domain");
    expect(labels("kategri")).toContain("Kategori");
    expect(labels("trackng")).toContain("Tracking");
    // …but not in short words, where one edit is half the word.
    expect(labels("dnx")).toEqual([]);
  });

  it("letters in order across the label, as a last resort", () => {
    expect(labels("idsts")).toEqual(["Identitas situs"]);
  });

  it("case and accents don't matter", () => {
    expect(labels("DOMAIN")).toEqual(["Domain"]);
    expect(normalize("Café & Kopi")).toBe("cafe kopi");
  });

  it("label beats keyword beats group", () => {
    const item = { label: "Konten situs", group: "Konten", keywords: ["konten"] };
    expect(scoreItem("konten", item)).toBeGreaterThan(scoreItem("konten", { label: "Hero", group: "Konten" }));
  });

  it("nothing matches → empty, never the whole menu", () => {
    expect(labels("zzzqqq")).toEqual([]);
  });
});
