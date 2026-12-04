-- Blog posts, per storefront (2026-12-05).
--
-- Their own table rather than a flag on lp_pages: a page is a footer link in a
-- hand-picked order with no date, a post is dated, has an excerpt and a cover,
-- and is listed newest-first at /blog. Folding them together would put an
-- "is this a post?" filter into every footer and page query that exists today.
--
-- Same security shape as lp_pages (20260811000000): RLS on, the public reads
-- what is published and nothing else, and NO write policy — the panel writes
-- through the service role behind requireAdmin (lib/actions/posts.ts), so a
-- browser holding the anon key or a user token cannot write here at all.

create table if not exists public.lp_posts (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.lp_sites(id) on delete cascade,
  slug text not null,
  title text not null,
  excerpt text not null default '',
  -- Sanitised HTML (lib/page-html, on write), like lp_pages.content.
  content text not null default '',
  cover_url text,
  published boolean not null default false,
  -- Set the first time a post is published and kept after: the date a reader
  -- sees should not move every time a typo is fixed.
  published_at timestamptz,
  author_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, slug)
);

create index if not exists lp_posts_site_published_idx
  on public.lp_posts (site_id, published, published_at desc);

alter table public.lp_posts enable row level security;

drop policy if exists "Public can read published posts" on public.lp_posts;
create policy "Public can read published posts"
  on public.lp_posts for select
  using (published = true);

comment on table public.lp_posts is
  'Blog posts per storefront, listed at /blog and served at /blog/[slug]. Written only by the service role behind requireAdmin.';
