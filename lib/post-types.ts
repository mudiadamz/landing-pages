/**
 * Blog post shapes (lp_posts, supabase/migrations/20261205000000_blog_posts.sql).
 *
 * A plain module, not the actions file: that one is "use server", where every
 * export becomes a server action and only async functions are allowed (I5).
 */
export type BlogPost = {
  id: string;
  site_id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  cover_url: string | null;
  published: boolean;
  published_at: string | null;
  updated_at: string;
};

export type BlogPostSummary = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover_url: string | null;
  published_at: string | null;
  /** Present on the panel listing; the public one only ever returns published. */
  published?: boolean;
};

export type BlogPage = {
  posts: BlogPostSummary[];
  page: number;
  pageCount: number;
  total: number;
};

export const BLOG_PAGE_SIZE = 9;

/** "5 Desember 2026" in the reader's locale. Pure, so server and client agree. */
export function formatPostDate(iso: string | null, locale: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(locale === "en" ? "en-GB" : "id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}
