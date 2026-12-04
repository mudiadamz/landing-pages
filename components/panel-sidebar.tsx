"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SiteLogo } from "@/components/site-logo";
import { BrandMark } from "@/components/brand-mark";
import { usePanelChrome } from "@/components/panel-chrome";
import { PanelNavSearch, type NavSearchHandle, type NavSearchItem } from "@/components/panel-nav-search";
import { foldedGroupsCookie } from "@/lib/panel-chrome";
import type { SiteBrand } from "@/lib/site-brand";
import type { FeatureKey } from "@/lib/features";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";

type AccountType = "company" | "agent" | "customer";
type Props = {
  accountType?: AccountType;
  canSell?: boolean;
  pendingActions?: number;
  features?: FeatureKey[];
  /**
   * The storefront this panel is being SERVED on — not the one the switcher below
   * is editing. A buyer opens "Pembelian saya" on the domain they bought from
   * (sessions don't cross domains), so the shell has to wear that domain's name.
   * It said ADM.UIUX everywhere, which on a niche storefront is a stranger's brand.
   */
  brand: SiteBrand;
  /** From the folded-groups cookie, read server-side so the first paint is right. */
  foldedGroups?: string[];
};

type NavItem = {
  href: string;
  labelKey: MessageKey;
  icon: typeof LayoutIcon;
  feature?: FeatureKey;
  external?: boolean;
  everyone?: boolean;
  sellerOnly?: boolean;
  publisherToo?: boolean;
  adminOnly?: boolean;
  /** Match the path exactly — for /panel, which is a prefix of every other route. */
  exact?: boolean;
  /** Opens a popup instead of navigating. */
  action?: "assets";
  /**
   * Words people search with that the label doesn't contain — both languages,
   * since the label is in one. See lib/panel-nav-search.ts.
   */
  keywords?: readonly string[];
};

type NavGroup = {
  /** Stable, [a-z] only: it is what the folded-groups cookie stores. */
  id: string;
  labelKey: MessageKey;
  items: NavItem[];
};

/**
 * Eight small groups by what you came to do.
 *
 * "Situs" used to hold nine things — domain next to hiring next to social links —
 * and "Sistem" six; past about five rows a list stops being scanned and starts
 * being searched. Now the store's own setup (domain, identity, categories) is
 * apart from what is written on it (Konten), and measurement (analytics,
 * tracking, scripts) is apart from the panel's own plumbing (Sistem). Every
 * group can be folded, and the search above the menu reaches everything anyway.
 */
const navGroups: NavGroup[] = [
  {
    id: "main",
    labelKey: "panel.navGroupMain",
    items: [
      { href: "/panel", labelKey: "panel.navDashboard", icon: HomeIcon, everyone: true, exact: true, keywords: ["beranda", "home", "ringkasan", "overview"] },
      { href: "/panel/purchases", labelKey: "panel.navPurchases", icon: ReceiptIcon, everyone: true, keywords: ["order", "pesanan", "beli", "invoice", "download", "unduh"] },
      { href: "/panel/favorites", labelKey: "panel.navFavorites", icon: HeartIcon, everyone: true, keywords: ["suka", "like", "wishlist", "simpan"] },
    ],
  },
  {
    // Everything you touch to sell something, in the order you touch it.
    id: "selling",
    labelKey: "panel.navGroupSelling",
    items: [
      { href: "/panel/products", labelKey: "panel.navProducts", icon: LayoutIcon, sellerOnly: true, keywords: ["product", "katalog", "ebook", "template", "landing page", "upload", "jual"] },
      { href: "#assets", labelKey: "panel.navAssets", icon: ImageIcon, sellerOnly: true, action: "assets", keywords: ["aset", "gambar", "image", "foto", "media", "file"] },
      { href: "/panel/sales", labelKey: "panel.navSales", icon: ChartIcon, feature: "stats", publisherToo: true, keywords: ["omzet", "revenue", "pendapatan", "laporan", "transaksi", "duitku", "order"] },
    ],
  },
  {
    id: "people",
    labelKey: "panel.navGroupUsers",
    items: [
      { href: "/panel/users", labelKey: "panel.navUsers", icon: UsersIcon, feature: "users", keywords: ["pengguna", "member", "akun", "customer", "pelanggan", "publisher", "ban"] },
      // Beside Users on purpose: a plan is a property of a user, and the two
      // screens are opened in the same breath — "who is on what, and what does
      // what cost".
      { href: "/panel/plans", labelKey: "panel.navPlans", icon: BadgeIcon, adminOnly: true, keywords: ["plan", "langganan", "subscription", "tier", "pricing", "pro"] },
      { href: "/panel/roles", labelKey: "panel.navRoles", icon: ShieldIcon, adminOnly: true, keywords: ["peran", "izin", "permission", "akses", "hak", "delegasi", "fitur"] },
    ],
  },
  {
    id: "messages",
    labelKey: "panel.navGroupMessages",
    items: [
      { href: "/panel/contacts", labelKey: "panel.navContacts", icon: MailIcon, feature: "contacts", keywords: ["contact", "formulir", "form", "lead"] },
      { href: "/panel/inbox", labelKey: "panel.navInbox", icon: InboxIcon, feature: "inbox", keywords: ["inbox", "email", "surat", "resend"] },
    ],
  },
  {
    // The storefront itself: where it lives, what it is called, how it is sorted.
    id: "store",
    labelKey: "panel.navGroupStore",
    items: [
      { href: "/panel/sites", labelKey: "panel.navDomains", icon: GlobeIcon, adminOnly: true, keywords: ["dns", "host", "hostname", "subdomain", "ssl", "url", "situs", "storefront"] },
      // Directly after Domain: same object, opposite half. Domain is the plumbing
      // (hostname, DNS, on/off), this is the content (name, logo, template, niche).
      { href: "/panel/branding", labelKey: "panel.navBranding", icon: BadgeIcon, adminOnly: true, keywords: ["logo", "nama toko", "favicon", "brand", "template", "tema", "palet", "warna", "niche"] },
      { href: "/panel/categories", labelKey: "panel.navCategories", icon: TagIcon, feature: "categories", keywords: ["category", "tag", "jenis"] },
    ],
  },
  {
    // What is written on the storefront, from its front page outwards.
    id: "content",
    labelKey: "panel.navGroupContent",
    items: [
      { href: "/panel/hero", labelKey: "panel.navHero", icon: HeroIcon, feature: "hero", keywords: ["banner", "header", "judul", "headline", "beranda"] },
      { href: "/panel/content", labelKey: "panel.navContent", icon: DocIcon, feature: "content", keywords: ["homepage", "teks", "copy", "faq"] },
      { href: "/panel/blog", labelKey: "panel.navBlog", icon: DocIcon, adminOnly: true, keywords: ["blog", "artikel", "tulisan", "post", "berita", "article"] },
      { href: "/panel/pages", labelKey: "panel.navPages", icon: PageIcon, adminOnly: true, keywords: ["page", "tentang", "about"] },
      // Beside Halaman: same job, different surface — those slugs are yours, these
      // three pages have fixed URLs.
      { href: "/panel/legal", labelKey: "panel.navLegal", icon: DocIcon, feature: "legal", keywords: ["privacy", "privasi", "terms", "syarat", "ketentuan", "refund", "kebijakan"] },
      { href: "/panel/links", labelKey: "panel.navLinks", icon: ChainIcon, adminOnly: true, keywords: ["social", "instagram", "whatsapp", "tiktok", "tautan"] },
      { href: "/panel/popup", labelKey: "panel.navPopup", icon: PopupIcon, adminOnly: true, keywords: ["promo", "pengumuman", "modal", "banner"] },
      { href: "/panel/hiring", labelKey: "panel.navHiring", icon: BadgeIcon, feature: "hiring", keywords: ["lowongan", "karir", "career", "job", "rekrut", "cv"] },
    ],
  },
  {
    id: "data",
    labelKey: "panel.navGroupData",
    items: [
      { href: "/panel/analytics", labelKey: "panel.navAnalytics", icon: PulseIcon, adminOnly: true, keywords: ["statistik", "pengunjung", "visitor", "traffic", "grafik"] },
      { href: "/panel/tracking", labelKey: "panel.navTracking", icon: TargetIcon, adminOnly: true, keywords: ["gtm", "pixel", "meta", "facebook", "ga4", "google analytics", "tawk", "live chat"] },
      { href: "/panel/custom-js", labelKey: "panel.navCustomJs", icon: CodeIcon, feature: "custom-js", keywords: ["script", "kode", "javascript", "code", "snippet"] },
    ],
  },
  {
    // The panel's own plumbing — rarely opened, so it sits last.
    id: "system",
    labelKey: "panel.navGroupSystem",
    items: [
      { href: "/panel/appearance", labelKey: "panel.navAppearance", icon: PaletteIcon, adminOnly: true, keywords: ["warna", "palet", "tema", "theme", "dark", "gelap", "tampilan panel"] },
      { href: "/panel/storage", labelKey: "panel.navStorage", icon: DatabaseIcon, adminOnly: true, keywords: ["file", "bucket", "penyimpanan", "disk", "ukuran"] },
    ],
  },
];

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 110-15 7.5 7.5 0 010 15z" />
    </svg>
  );
}
function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 9l6 6 6-6" />
    </svg>
  );
}

/* A rosette: a mark applied to a thing, which is what a storefront's identity is.
 * Deliberately unlike GlobeIcon next to it — the two rows edit the same object and
 * a similar glyph would make them read as one screen split in half by accident. */
function BadgeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <circle cx="12" cy="9" r="6" strokeWidth={2} />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.5 14.2L7 22l5-2.5 5 2.5-1.5-7.8" />
    </svg>
  );
}

/* A small card layered over a larger one — the popup sitting over the preview.
 * Its own glyph rather than the TargetIcon it used to share with Tracking, which
 * made two unrelated rows look like the same tool. */
function GlobeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9" strokeWidth={2} />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12h18M12 3c2.5 2.4 2.5 15.6 0 18M12 3c-2.5 2.4-2.5 15.6 0 18" />
    </svg>
  );
}
function PopupIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5h11a1 1 0 011 1v4M4 5a1 1 0 00-1 1v9a1 1 0 001 1h4" />
      <rect x="10" y="11" width="11" height="8" rx="1.5" strokeWidth={2} />
    </svg>
  );
}
function PaletteIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828L11 19.5M7 17h.01" />
    </svg>
  );
}
function HeartIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
    </svg>
  );
}
function LayoutIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
    </svg>
  );
}
function ChartIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  );
}
function HomeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </svg>
  );
}
function MailIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
    </svg>
  );
}
function InboxIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
    </svg>
  );
}
function HeroIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5h16M4 5v9a2 2 0 002 2h5m-7-11v0m9 3l3 3m0 0l3-3m-3 3V9m0 12v-5" />
    </svg>
  );
}
function PageIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 4h7l4 4v12a1 1 0 01-1 1H7a1 1 0 01-1-1V5a1 1 0 011-1z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 4v5h5M9 13h6M9 16h4" />
    </svg>
  );
}

function ChainIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.5 13.5a4 4 0 005.66 0l3-3a4 4 0 10-5.66-5.66l-1 1" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.5 10.5a4 4 0 00-5.66 0l-3 3a4 4 0 105.66 5.66l1-1" />
    </svg>
  );
}

function DocIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  );
}
function ShieldIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    </svg>
  );
}
function DatabaseIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7c0 1.657 3.582 3 8 3s8-1.343 8-3-3.582-3-8-3-8 1.343-8 3z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v5c0 1.657 3.582 3 8 3s8-1.343 8-3V7M4 12v5c0 1.657 3.582 3 8 3s8-1.343 8-3v-5" />
    </svg>
  );
}
function PulseIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12h4l3 8 4-16 3 8h4" />
    </svg>
  );
}
function TargetIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 12m-9 0a9 9 0 1018 0 9 9 0 10-18 0" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 12m-5 0a5 5 0 1010 0 5 5 0 10-10 0M12 12m-1 0a1 1 0 102 0 1 1 0 10-2 0" />
    </svg>
  );
}
function CodeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
    </svg>
  );
}
function TagIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5a1.99 1.99 0 011.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
    </svg>
  );
}
function UsersIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  );
}
function ReceiptIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
    </svg>
  );
}
function ImageIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  );
}

function isActive(item: NavItem, pathname: string): boolean {
  // Exact for /panel — as a prefix it would light up on every page. Elsewhere
  // the trailing slash keeps /panel/product off /panel/products.
  if (item.action || item.external) return false;
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function NavContent({
  groups,
  pendingActions = 0,
  collapsed = false,
  folded,
  onToggleGroup,
  onItemClick,
  onOpenAssets,
}: {
  /** Already filtered to what this account may see. */
  groups: NavGroup[];
  pendingActions?: number;
  /** Desktop rail. Every rule below is `md:`-scoped — the mobile drawer is always full. */
  collapsed?: boolean;
  folded: ReadonlySet<string>;
  onToggleGroup: (id: string) => void;
  onItemClick?: () => void;
  onOpenAssets?: () => void;
}) {
  const t = useT();
  const pathname = usePathname();

  return (
    <>
      <nav aria-label={t("panel.menu")} className="flex flex-col gap-2 py-2">
        {groups.map((group) => {
          // The group holding the page you are on never folds — a folded group
          // would hide the one row that says where you are.
          const hasActive = group.items.some((item) => isActive(item, pathname));
          const isFolded = folded.has(group.id) && !hasActive;
          const groupLabel = t(group.labelKey);
          const listId = `panel-nav-${group.id}`;

          return (
            <div key={group.id}>
              {/* A group heading in a 64px rail is a truncated word, so it goes —
                  and the rail never folds: its icons are the whole menu. */}
              <button
                type="button"
                onClick={() => onToggleGroup(group.id)}
                aria-expanded={!isFolded}
                aria-controls={listId}
                title={t("panel.navGroupToggle", { group: groupLabel })}
                className={`group/h flex w-full items-center gap-1 rounded-md px-2.5 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--muted)]/80 hover:text-foreground ${
                  collapsed ? "md:hidden" : ""
                }`}
              >
                <span className="truncate">{groupLabel}</span>
                <ChevronIcon
                  className={`ml-auto h-3 w-3 shrink-0 opacity-50 transition-transform group-hover/h:opacity-100 ${
                    isFolded ? "-rotate-90" : ""
                  }`}
                />
              </button>
              <div
                id={listId}
                className={`flex-col gap-px ${isFolded ? (collapsed ? "hidden md:flex" : "hidden") : "flex"}`}
              >
                {group.items.map((item) => {
                  const active = isActive(item, pathname);
                  const Icon = item.icon;
                  const linkClass = `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors md:py-1.5 md:text-[0.8125rem] ${
                    collapsed ? "md:justify-center md:px-0 md:py-2" : ""
                  } ${
                    active
                      ? "bg-[var(--accent-subtle)] font-medium text-[var(--primary)]"
                      : "text-[var(--muted)] hover:bg-[var(--background)] hover:text-foreground"
                  }`;
                  const badgeCount = item.href === "/panel/users" ? pendingActions : 0;
                  const label = t(item.labelKey);
                  const content = (
                    <>
                      <span className="relative flex shrink-0 items-center">
                        <Icon className={`h-4 w-4 shrink-0 ${collapsed ? "md:h-5 md:w-5" : ""}`} />
                        {/* In the rail the count has nowhere to sit, so it becomes a
                            dot on the icon — still "something needs you". */}
                        {badgeCount > 0 && collapsed && (
                          <span
                            className="absolute -right-1 -top-1 hidden h-2 w-2 rounded-full bg-amber-500 ring-2 ring-[var(--card)] md:block"
                            aria-hidden
                          />
                        )}
                      </span>
                      <span className={`truncate ${collapsed ? "md:hidden" : ""}`}>{label}</span>
                      {badgeCount > 0 && (
                        <span
                          className={`ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[0.6875rem] font-semibold text-white ${
                            collapsed ? "md:hidden" : ""
                          }`}
                          title={t("panel.pendingActions", { count: badgeCount })}
                        >
                          {badgeCount}
                        </span>
                      )}
                    </>
                  );
                  // The label survives as a tooltip, the only thing naming the row
                  // once the text is hidden.
                  const rowTitle = collapsed ? label : undefined;

                  if (item.action === "assets") {
                    return (
                      <button
                        key={item.href}
                        type="button"
                        onClick={() => {
                          onOpenAssets?.();
                          onItemClick?.();
                        }}
                        title={rowTitle}
                        className={linkClass}
                      >
                        {content}
                      </button>
                    );
                  }

                  return item.external ? (
                    <a
                      key={item.href}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onItemClick}
                      title={rowTitle}
                      className={linkClass}
                    >
                      {content}
                    </a>
                  ) : (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onItemClick}
                      aria-current={active ? "page" : undefined}
                      title={rowTitle}
                      className={linkClass}
                    >
                      {content}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Only "view site" here. Signing out lives in the account menu in the
          topbar, next to the identity it belongs to. */}
      <div className="mt-auto border-t border-[var(--border)] py-2">
        <Link
          href="/"
          onClick={onItemClick}
          title={collapsed ? t("panel.viewSite") : undefined}
          className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-[var(--muted)] transition-colors hover:bg-[var(--background)] hover:text-foreground md:py-1.5 md:text-[0.8125rem] ${
            collapsed ? "md:justify-center md:px-0 md:py-2" : ""
          }`}
        >
          <HomeIcon className={`h-4 w-4 shrink-0 ${collapsed ? "md:h-5 md:w-5" : ""}`} />
          <span className={collapsed ? "md:hidden" : ""}>{t("panel.viewSite")}</span>
        </Link>
      </div>
    </>
  );
}

/** Outside the component, like components/panel-chrome.tsx: writing document.cookie mutates something React does not own. */
function rememberFolded(folded: ReadonlySet<string>) {
  document.cookie = foldedGroupsCookie([...folded]);
}

/** Typing in a field (or the code editor) — where "/" is a character, not a shortcut. */
function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

export function PanelSidebar({
  accountType,
  canSell,
  pendingActions,
  features = [],
  brand,
  foldedGroups = [],
}: Props) {
  const t = useT();
  const router = useRouter();
  const { collapsed, mobileOpen, setMobileOpen, closeMobile, openAssets } = usePanelChrome();
  const close = closeMobile;
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set(foldedGroups));
  const [searching, setSearching] = useState(false);
  const [railSearchOpen, setRailSearchOpen] = useState(false);
  const searchRef = useRef<NavSearchHandle>(null);

  // What this account may see — computed once, shared by the menu and the search,
  // so the search can never offer a screen the menu would hide.
  const groups = useMemo(() => {
    const isVisible = (item: NavItem) => {
      if (item.everyone) return true;
      if (item.adminOnly) return accountType === "company";
      if (item.sellerOnly) return !!canSell;
      if (item.feature) return features.includes(item.feature) || (!!item.publisherToo && accountType === "agent");
      return true;
    };
    return navGroups
      .map((g) => ({ ...g, items: g.items.filter(isVisible) }))
      .filter((g) => g.items.length > 0);
  }, [accountType, canSell, features]);

  const searchItemsList = useMemo<NavSearchItem[]>(
    () => [
      ...groups.flatMap((g) =>
        g.items.map((item) => ({
          key: item.href,
          label: t(item.labelKey),
          group: t(g.labelKey),
          keywords: item.keywords,
          icon: item.icon,
        })),
      ),
      { key: "/", label: t("panel.viewSite"), group: "", keywords: ["storefront", "toko", "website", "beranda"], icon: HomeIcon },
    ],
    [groups, t],
  );

  const toggleGroup = useCallback((id: string) => {
    setFolded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      rememberFolded(next);
      return next;
    });
  }, []);

  const go = useCallback(
    (picked: NavSearchItem) => {
      setRailSearchOpen(false);
      setSearching(false);
      close();
      if (picked.key === "#assets") openAssets();
      else router.push(picked.key);
    },
    [close, openAssets, router],
  );

  // ⌘K / Ctrl+K anywhere in the panel, and "/" when not typing: jump to search.
  // In the 64px rail there is no field to focus, so it opens the floating one.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const combo = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      const slash = e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target);
      if (!combo && !slash) return;
      e.preventDefault();
      const desktop = window.matchMedia("(min-width: 768px)").matches;
      if (desktop && collapsed) setRailSearchOpen(true);
      else {
        if (!desktop) setMobileOpen(true);
        // After the drawer has rendered open.
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [collapsed, setMobileOpen]);

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={close}
          aria-hidden
        />
      )}

      {/* Sidebar: desktop fixed, mobile as drawer. On desktop it collapses to a
          64px rail — a WIDTH, not a hidden sidebar: the icons stay reachable.
          Expanded it is 240px now, not 256: the rows are denser, and the content
          gets the difference. */}
      <aside
        className={`fixed left-0 top-0 z-40 flex h-full w-[82vw] max-w-xs flex-col border-r border-[var(--border)] bg-[var(--card)] transition-transform duration-200 ease-out md:translate-x-0 md:transition-[width] ${
          collapsed ? "md:w-16" : "md:w-60"
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div
          className={`flex h-14 shrink-0 items-center justify-between border-b border-[var(--border)] px-4 md:border-0 ${
            collapsed ? "md:justify-center md:px-0" : ""
          }`}
        >
          <Link
            href="/panel"
            className="flex items-center text-base font-semibold text-foreground"
            onClick={close}
            title={collapsed ? brand.name : undefined}
          >
            {/* A wordmark squeezed into a 64px rail is an unreadable smear, so the
                rail wears the square mark instead (see lib/site-brand.ts). */}
            <span className={collapsed ? "md:hidden" : ""}>
              <SiteLogo brand={brand} imgClassName="h-7 w-auto max-w-[150px]" markClassName="h-6 w-6" />
            </span>
            <span className={collapsed ? "hidden md:block" : "hidden"}>
              {brand.iconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={brand.iconUrl} alt="" className="h-7 w-7 rounded-md object-cover" />
              ) : (
                <BrandMark className="h-7 w-7" />
              )}
            </span>
          </Link>
          <button
            type="button"
            onClick={close}
            aria-label={t("panel.closeMenu")}
            className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--background)] hover:text-foreground md:hidden"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Search: a field in the full sidebar (and the phone drawer, which is
            always full), a button in the rail that opens the same field beside it. */}
        <div className={`shrink-0 px-3 pt-3 ${collapsed ? "md:hidden" : ""}`}>
          <PanelNavSearch ref={searchRef} items={searchItemsList} onSelect={go} onQueryChange={(q) => setSearching(!!q.trim())} />
        </div>
        <div className={collapsed ? "hidden shrink-0 justify-center pt-2 md:flex" : "hidden"}>
          <button
            type="button"
            onClick={() => setRailSearchOpen(true)}
            title={`${t("panel.navSearchLabel")} (⌘K)`}
            aria-label={t("panel.navSearchLabel")}
            className="rounded-md p-2 text-[var(--muted)] hover:bg-[var(--background)] hover:text-foreground"
          >
            <SearchIcon className="h-5 w-5" />
          </button>
        </div>

        <div
          // While a search has results on screen the menu steps aside — except in
          // the desktop rail, whose search floats beside it instead.
          className={`flex-1 flex-col overflow-y-auto px-3 pb-[env(safe-area-inset-bottom)] ${
            collapsed ? "md:px-2" : ""
          } ${searching ? (collapsed ? "hidden md:flex" : "hidden") : "flex"}`}
        >
          <NavContent
            groups={groups}
            pendingActions={pendingActions}
            collapsed={collapsed}
            folded={folded}
            onToggleGroup={toggleGroup}
            onItemClick={close}
            onOpenAssets={openAssets}
          />
        </div>
      </aside>

      {/* The rail's search, floating beside it. */}
      {railSearchOpen && (
        <>
          <div className="fixed inset-0 z-40 hidden md:block" onClick={() => setRailSearchOpen(false)} aria-hidden />
          <div className="fixed left-[4.5rem] top-3 z-50 hidden w-80 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-xl md:block">
            <PanelNavSearch items={searchItemsList} onSelect={go} onDismiss={() => setRailSearchOpen(false)} autoFocus />
          </div>
        </>
      )}

      {/* Spacer: holds the place the fixed sidebar occupies, at whichever width. */}
      <div
        className={`hidden shrink-0 transition-[width] md:block ${collapsed ? "w-16" : "w-60"}`}
        aria-hidden
      />
    </>
  );
}
