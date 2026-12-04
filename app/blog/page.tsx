import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCategories } from "@/lib/actions/landing-pages";
import { getPublishedPosts } from "@/lib/actions/posts";
import { currentSite } from "@/lib/site-resolve";
import { TemplateHeader, TemplateFooter } from "@/lib/templates/chrome";
import { formatPostDate } from "@/lib/post-types";
import { translator } from "@/lib/i18n";
import { requestLocale } from "@/lib/i18n/request";

export async function generateMetadata(): Promise<Metadata> {
  const [site, locale] = await Promise.all([currentSite(), requestLocale()]);
  const t = translator(locale);
  return {
    title: `${t("blog.title")} — ${site.name}`,
    description: t("blog.intro", { site: site.name }),
    alternates: { canonical: "/blog" },
  };
}

/**
 * The storefront's blog: published posts, newest first, nine to a page.
 * In the storefront's own chrome, like an editorial page (app/p/[slug]).
 */
export default async function BlogIndex({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const sp = await searchParams;
  const pageNum = Math.max(1, parseInt(Array.isArray(sp.page) ? sp.page[0] : sp.page ?? "", 10) || 1);
  const supabase = await createClient();
  const [{ data: { user } }, categories, blog, site, locale] = await Promise.all([
    supabase.auth.getUser(),
    getCategories(),
    getPublishedPosts(pageNum),
    currentSite(),
    requestLocale(),
  ]);
  const t = translator(locale);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <TemplateHeader user={user} categories={categories} />
      <main className="flex-1">
        <section className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
          <h1 className="text-foreground">{t("blog.title")}</h1>
          <p className="mt-3 max-w-2xl text-base text-[var(--muted)] sm:text-lg">
            {t("blog.intro", { site: site.name })}
          </p>

          {blog.posts.length === 0 ? (
            <p className="mt-10 rounded-2xl bg-[var(--accent-subtle)] px-6 py-12 text-center text-sm text-[var(--muted)]">
              {t("blog.empty")}
            </p>
          ) : (
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {blog.posts.map((post) => (
                <li key={post.id}>
                  <Link
                    href={`/blog/${post.slug}`}
                    className="group flex h-full flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] transition-shadow hover:shadow-md"
                  >
                    {post.cover_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={post.cover_url}
                        alt=""
                        loading="lazy"
                        className="aspect-[16/9] w-full object-cover"
                      />
                    )}
                    <span className="flex flex-1 flex-col p-5">
                      {post.published_at && (
                        <time
                          dateTime={post.published_at}
                          className="font-mono text-xs lowercase text-[var(--muted)]"
                        >
                          {formatPostDate(post.published_at, locale)}
                        </time>
                      )}
                      <h2 className="mt-1.5 text-lg text-foreground group-hover:text-[var(--primary)]">
                        {post.title}
                      </h2>
                      {post.excerpt && (
                        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[var(--muted)]">
                          {post.excerpt}
                        </p>
                      )}
                      <span className="mt-auto pt-4 text-sm font-medium text-[var(--primary)]">
                        {t("blog.readMore")} →
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {blog.pageCount > 1 && (
            <nav className="mt-10 flex items-center justify-between gap-3" aria-label={t("blog.pagerLabel")}>
              {blog.page > 1 ? (
                <Link href={blog.page === 2 ? "/blog" : `/blog?page=${blog.page - 1}`} rel="prev" className="text-sm font-medium text-[var(--primary)]">
                  {t("home.pagerPrev")}
                </Link>
              ) : (
                <span />
              )}
              <span className="font-mono text-xs text-[var(--muted)]">
                {blog.page} / {blog.pageCount}
              </span>
              {blog.page < blog.pageCount ? (
                <Link href={`/blog?page=${blog.page + 1}`} rel="next" className="text-sm font-medium text-[var(--primary)]">
                  {t("home.pagerNext")}
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </section>
      </main>
      <TemplateFooter />
    </div>
  );
}
