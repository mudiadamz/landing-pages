-- The storefront logo for the DARK theme (2026-12-05, "smart logo").
--
-- logo_url stays the light-theme logo. On upload the panel measures the image
-- (lib/logo-variants.ts) and, when its ink would vanish on one theme, stores a
-- recoloured variant for that theme — here when the original is dark ink, or in
-- logo_url when the original was drawn for dark backgrounds. Null = the one
-- logo reads on both (or has its own background), so SiteLogo shows logo_url
-- everywhere, exactly as before this column existed.
--
-- lp_sites is a full-grant table (no per-column list), so the existing UPDATE
-- policies decide who can write this, the same as logo_url.
alter table public.lp_sites
  add column if not exists logo_url_dark text default null;

comment on column public.lp_sites.logo_url_dark is
  'Logo for the dark theme. Generated on upload when logo_url would not read on a dark background; null = logo_url works on both.';
