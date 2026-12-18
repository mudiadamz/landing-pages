"use server";

import { unstable_cache, revalidatePath } from "next/cache";
import { expireTag } from "@/lib/cache-expire";
import { createClient as createSupabaseJS } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/actions/profiles";
import { currentSiteId } from "@/lib/site-resolve";
import { slugFromTitle, isValidSlug } from "@/lib/slug";
import { sanitizePageHtml } from "@/lib/page-html";
import { BLOG_PAGE_SIZE, type BlogPage, type BlogPost, type BlogPostSummary } from "@/lib/post-types";

/**
 * Blog posts — dated writing per storefront, listed at /blog.
 *
 * Built like lib/actions/pages.ts on purpose: public reads go through the anon
 * key (so RLS decides what "published" means), cached per site with the site id
 * as an ARGUMENT (I1/I2); every write goes through the service role behind
 * requireAdmin, because lp_posts has no write policy at all.
 *
 * Every public read swallows errors into "nothing": the footer asks whether a
 * blog exists on every page, and a missing table (code deployed before its
 * migration) must cost a hidden link, not a broken site.
 */

const anon = () =>
  createSupabaseJS(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

const SUMMARY_COLS = "id, slug, title, excerpt, cover_url, published_at";
const FULL_COLS = "id, site_id, slug, title, excerpt, content, cover_url, published, published_at, updated_at";

/** One page of published posts, newest first. */
const readPublishedPosts = unstable_cache(
  async (siteId: string, page: number): Promise<BlogPage> => {
    try {
      const from = (page - 1) * BLOG_PAGE_SIZE;
      const { data, count } = await anon()
        .from("lp_posts")
        .select(SUMMARY_COLS, { count: "exact" })
        .eq("site_id", siteId)
        .eq("published", true)
        .order("published_at", { ascending: false, nullsFirst: false })
        .range(from, from + BLOG_PAGE_SIZE - 1);
      const total = count ?? 0;
      return {
        posts: (data ?? []) as BlogPostSummary[],
        page,
        pageCount: Math.max(1, Math.ceil(total / BLOG_PAGE_SIZE)),
        total,
      };
    } catch {
      return { posts: [], page, pageCount: 1, total: 0 };
    }
  },
  ["blog-posts"],
  { revalidate: 120, tags: ["blog-posts"] },
);

export async function getPublishedPosts(page = 1): Promise<BlogPage> {
  return readPublishedPosts(await currentSiteId(), Math.max(1, Math.floor(page) || 1));
}

/** Does this storefront have a blog worth linking to? Drives the footer link. */
const readHasPosts = unstable_cache(
  async (siteId: string): Promise<boolean> => {
    try {
      const { count, error } = await anon()
        .from("lp_posts")
        .select("id", { count: "exact", head: true })
        .eq("site_id", siteId)
        .eq("published", true);
      return !error && (count ?? 0) > 0;
    } catch {
      return false;
    }
  },
  ["blog-has-posts"],
  { revalidate: 120, tags: ["blog-posts"] },
);

export async function hasPublishedPosts(): Promise<boolean> {
  return readHasPosts(await currentSiteId());
}

/** One published post. Null when missing or still a draft. */
export async function getPublishedPost(slug: string): Promise<BlogPost | null> {
  try {
    const { data } = await anon()
      .from("lp_posts")
      .select(FULL_COLS)
      .eq("site_id", await currentSiteId())
      .eq("slug", slug.trim().toLowerCase())
      .eq("published", true)
      .maybeSingle();
    return (data as BlogPost) ?? null;
  } catch {
    return null;
  }
}

/** Every published post's slug and date, for the sitemap. */
export async function getPostsForSitemap(): Promise<{ slug: string; updated_at: string }[]> {
  try {
    const { data } = await anon()
      .from("lp_posts")
      .select("slug, updated_at")
      .eq("site_id", await currentSiteId())
      .eq("published", true)
      .limit(1000);
    return (data ?? []) as { slug: string; updated_at: string }[];
  } catch {
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/*  Panel                                                                      */
/* -------------------------------------------------------------------------- */

/** Every post for the current storefront, drafts included, newest first. */
export async function listPosts(): Promise<BlogPostSummary[]> {
  if (!(await requireAdmin())) return [];
  const { data } = await createAdminClient()
    .from("lp_posts")
    .select(`${SUMMARY_COLS}, published, created_at`)
    .eq("site_id", await currentSiteId())
    .order("created_at", { ascending: false });
  return (data ?? []) as BlogPostSummary[];
}

export async function getPostForEdit(id: string): Promise<BlogPost | null> {
  if (!(await requireAdmin())) return null;
  const { data } = await createAdminClient()
    .from("lp_posts")
    .select(FULL_COLS)
    // Scoped to this storefront as well as this id: an admin of one site should
    // not reach another site's post by pasting its uuid.
    .eq("site_id", await currentSiteId())
    .eq("id", id)
    .maybeSingle();
  return (data as BlogPost) ?? null;
}

function revalidateBlog(slug?: string) {
  expireTag("blog-posts");
  // The footer's Blog link appears or disappears with the first/last post.
  revalidatePath("/", "layout");
  revalidatePath("/blog");
  if (slug) revalidatePath(`/blog/${slug}`);
}

export async function createPost(
  title: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Akses ditolak." };

  const clean = title.trim().slice(0, 160);
  if (!clean) return { ok: false, error: "Judul wajib diisi." };

  const siteId = await currentSiteId();
  const admin = createAdminClient();

  // Unique per site, so the suffix search is scoped the same way.
  const base = slugFromTitle(clean) || "tulisan";
  let slug = base;
  for (let n = 2; n < 60; n++) {
    const { data: clash } = await admin
      .from("lp_posts")
      .select("id")
      .eq("site_id", siteId)
      .eq("slug", slug)
      .maybeSingle();
    if (!clash) break;
    slug = `${base}-${n}`;
  }
  if (!isValidSlug(slug)) return { ok: false, error: "Judul tidak bisa dijadikan URL." };

  const {
    data: { user },
  } = await (await createClient()).auth.getUser();

  const { data, error } = await admin
    .from("lp_posts")
    .insert({ site_id: siteId, slug, title: clean, author_id: user?.id ?? null })
    .select("id")
    .single();

  if (error || !data) {
    console.error("createPost error:", error);
    return { ok: false, error: "Gagal membuat tulisan." };
  }
  revalidateBlog();
  return { ok: true, id: data.id };
}

/** A cover is an image URL — http(s) or a site path — or nothing. */
function cleanCoverUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (v.startsWith("/") && !v.startsWith("//")) return v.slice(0, 1000);
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 1000) : null;
  } catch {
    return null;
  }
}

export async function savePost(input: {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  coverUrl: string;
  content: string;
  published: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Akses ditolak." };

  const title = input.title.trim().slice(0, 160);
  const slug = input.slug.trim().toLowerCase();
  if (!title) return { ok: false, error: "Judul wajib diisi." };
  if (!isValidSlug(slug)) {
    return { ok: false, error: "URL hanya boleh huruf kecil, angka, dan tanda hubung." };
  }
  const cover = cleanCoverUrl(input.coverUrl);
  if (input.coverUrl.trim() && !cover) {
    return { ok: false, error: "Gambar sampul harus berupa URL http(s)." };
  }

  const siteId = await currentSiteId();
  const admin = createAdminClient();

  const { data: current } = await admin
    .from("lp_posts")
    .select("slug, published_at")
    .eq("site_id", siteId)
    .eq("id", input.id)
    .maybeSingle();
  if (!current) return { ok: false, error: "Tulisan tidak ditemukan." };

  const { data: clash } = await admin
    .from("lp_posts")
    .select("id")
    .eq("site_id", siteId)
    .eq("slug", slug)
    .neq("id", input.id)
    .maybeSingle();
  if (clash) return { ok: false, error: "URL itu sudah dipakai tulisan lain." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("lp_posts")
    .update({
      title,
      slug,
      excerpt: input.excerpt.trim().slice(0, 300),
      cover_url: cover,
      // Sanitised on write, not on render — same reasoning as lp_pages.
      content: sanitizePageHtml(input.content),
      published: !!input.published,
      // The first publish dates the post, and that date stays: fixing a typo
      // later must not move it to the top of the blog.
      published_at: input.published ? (current.published_at ?? now) : current.published_at,
      updated_at: now,
    })
    .eq("site_id", siteId)
    .eq("id", input.id);

  if (error) {
    console.error("savePost error:", error);
    return { ok: false, error: "Gagal menyimpan." };
  }
  revalidateBlog(slug);
  if (current.slug !== slug) revalidatePath(`/blog/${current.slug}`);
  return { ok: true };
}

export async function deletePost(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Akses ditolak." };
  const { error } = await createAdminClient()
    .from("lp_posts")
    .delete()
    .eq("site_id", await currentSiteId())
    .eq("id", id);
  if (error) {
    console.error("deletePost error:", error);
    return { ok: false, error: "Gagal menghapus." };
  }
  revalidateBlog();
  return { ok: true };
}
