import Link from "next/link";
import { SocialLinksCompact } from "@/components/social-links-compact";
import { OtherLinksButton } from "./other-links";
import { BrandAvatar } from "@/components/site-logo";
import { LanguageFlagMenu } from "@/components/language-switcher";
import { VerifiedBadge } from "@/components/verified-badge";
import { siteBrand } from "@/lib/site-brand";
import { LinkbioFooter } from "./chrome";
import { SearchProvider, SearchToggle } from "./linkbio-search";
import { LinkbioListing } from "./listing";
import type { TemplateProps } from "../registry";
import { translator } from "@/lib/i18n";
import { fixedImage, responsiveImage } from "@/lib/image-src";

/** Signed-in goes to the panel; everyone else to the login screen. */
function AccountIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={2.75} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="8" r="3.5" strokeLinecap="round" />
      <path strokeLinecap="round" d="M4.5 20a7.5 7.5 0 0115 0" />
    </svg>
  );
}

/**
 * A link-in-bio page: profile block, then a vertical stack of tappable rows.
 *
 * NO HEADER, on purpose. This is the one page where chrome would break the whole
 * idea — a bio card with a nav bar above it is just a website again. Secondary
 * pages still get LinkbioHeader so a visitor who taps through can get back.
 *
 * Also no hero config, no testimonials, no FAQ. The format's entire premise is
 * that there is nothing to read and nothing to scroll past: the links ARE the
 * page. Everything added here costs a tap somewhere else.
 *
 * Categories become filter chips rather than a nav rail, because on this shape
 * they are a way to shorten the list, not a place to go.
 */
export function LinkbioHome({
  site,
  categories,
  user,
  founder,
  listing,
  query,
  sort,
  activeCategories,
  otherLinks,
  socialUrls,
  locale,
}: TemplateProps) {
  const t = translator(locale);
  const parents = categories.filter((c) => !c.parent_id);
  // A founder card that is switched off, or has no name, falls back to the
  // storefront's own identity rather than rendering an empty person.
  const showFounder = founder.enabled && !!founder.name.trim();
  // The cover belongs to the founder card, and shows only when that card does.
  const cover = showFounder ? founder.coverUrl.trim() : "";
  // Resized by Vercel when the address allows it (lib/image-src.ts): the cover
  // was served at full upload size for a 15rem banner.
  const coverImg = responsiveImage(cover, [640, 828, 1200, 1920]);
  const photoImg = fixedImage(founder.photoUrl, 112);

  return (
    <SearchProvider query={query} locale={locale}>
    <div
      data-template="linkbio"
      className="relative flex min-h-screen flex-col bg-background text-foreground"
    >
      {/* Cover. Starts at the document's true top and, with viewport-fit=cover,
          is pulled up by the safe-area inset so it fills the status-bar strip in
          a standalone window instead of leaving a band of page colour there.
          A regular browser tab paints its own chrome and no page can reach it —
          the image stops at the top of the viewport there.

          Fades into the page rather than ending on a line, so the profile below
          sits ON the cover instead of under a separate block. aria-hidden: it is
          decoration, and the name it sits behind is the actual heading. */}
      {cover && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 z-0 overflow-hidden"
          style={{
            top: "calc(-1 * env(safe-area-inset-top, 0px))",
            height: "calc(15rem + env(safe-area-inset-top, 0px))",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img {...coverImg} sizes="100vw" alt="" className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-[var(--background)]" />
        </div>
      )}
      {/* Three icons, and deliberately only three.
          The page still renders no header — a nav bar would turn the bio card
          back into a website (see below). These sit in the margin above the card
          as bare glyphs with no bar, no border and no wordmark, so they read as
          controls on the page rather than as chrome around it. */}
      {/* z-20, above main's z-10: the language menu drops down over the
          avatar, and at an equal z-index the later main would paint over it. */}
      <div className="relative z-20 mx-auto flex w-full max-w-xl items-center justify-end gap-0.5 px-3 pt-3">
        <SearchToggle />
        <Link
          href={user ? "/panel" : "/login"}
          aria-label={user ? t("nav.panel") : t("nav.signIn")}
          title={user ? t("nav.panel") : t("nav.signIn")}
          // Coloured circle to match the search button and the flag.
          className="flex h-9 w-9 items-center justify-center rounded-full transition-all duration-150 hover:bg-[var(--accent-subtle)] active:scale-[0.95]"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[linear-gradient(135deg,#f472b6,#8b5cf6)] text-white ring-1 ring-black/10 dark:ring-white/20">
            <AccountIcon className="h-3.5 w-3.5" />
          </span>
        </Link>
        {/* The language, as its flag. The theme toggle sits in the footer on
            this page, where the language switcher is on the others. */}
        <LanguageFlagMenu current={locale} label={t("nav.language")} />
      </div>

      <main className="relative z-10 mx-auto w-full max-w-xl flex-1 px-5 pb-6 pt-6 sm:pt-8">
        {/* Profile: the FOUNDER, not the storefront.
            A link-in-bio page is somebody's page — the photo, the name and the
            one line under it are the same card the checkout page already shows,
            so the person is identical on both and cannot drift. The site's own
            icon and name are the fallback for a storefront whose founder card is
            switched off. */}
        <div className="flex flex-col items-center text-center">
          {showFounder && founder.photoUrl ? (
            /* Plain <img>: the photo can be a local path or an uploaded URL,
               and next/image would need every storage host configured. */
            <span
              // The portrait in a glowing "fire and ice" ring that slowly turns
              // (app/globals.css, .avatar-fire-*; still for reduced motion). The
              // inner ring is the page colour, so the photo reads as sitting IN
              // the fire rather than bordered by it.
              className="relative inline-flex rounded-full p-1"
            >
              <span aria-hidden className="avatar-fire-halo" />
              <span aria-hidden className="avatar-fire-glow" />
              <span aria-hidden className="avatar-fire-ring" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                {...photoImg}
                // The likely largest thing on a phone's first screen.
                fetchPriority="high"
                alt={founder.name}
                className="relative h-24 w-24 rounded-full object-cover ring-2 ring-[var(--background)] sm:h-28 sm:w-28"
              />
            </span>
          ) : (
            <BrandAvatar brand={siteBrand(site, locale)} />
          )}
          <h1 className="mt-4 flex items-center justify-center gap-1.5 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            <span className="min-w-0 truncate">{showFounder ? founder.name : site.name}</span>
            {showFounder && founder.verified && <VerifiedBadge className="h-5 w-5 sm:h-6 sm:w-6" locale={locale} />}
          </h1>
          {(showFounder ? founder.role : site.tagline) && (
            <p className="mt-2 max-w-md text-base leading-relaxed text-[var(--muted)] sm:text-lg">
              {showFounder ? founder.role : site.tagline}
            </p>
          )}
          {/* Icons only, and capped: labels wrapped this row onto a second line
              to spell out four words the glyphs already say. The link button
              joins the same row and renders nothing when the list is empty. */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <SocialLinksCompact urls={socialUrls} />
            <OtherLinksButton links={otherLinks} locale={locale} />
          </div>
        </div>

        {/* Chips, search field, list and pager. Filtering and paging fetch the
            list alone and swap it in place (listing.tsx) — the profile above is
            not re-rendered. Keyed on what the SERVER rendered, so a server
            navigation (a submitted search, a shared link) remounts it with fresh
            data instead of keeping the previous client state. */}
        <LinkbioListing
          key={`${query}|${sort}|${activeCategories.join(",")}|${listing.page}`}
          initial={listing}
          initialCategories={activeCategories}
          query={query ?? ""}
          sort={sort ?? "newest"}
          chips={parents.map((c) => ({ id: c.id, slug: c.slug, name: c.name }))}
          locale={locale}
        />
      </main>

      <LinkbioFooter themeInsteadOfLanguage />
    </div>
    </SearchProvider>
  );
}
