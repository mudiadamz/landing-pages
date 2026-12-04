import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCategories } from "@/lib/actions/landing-pages";
import { getPublishedPost } from "@/lib/actions/posts";
import { currentOrigin, currentSite } from "@/lib/site-resolve";
import { TemplateHeader, TemplateFooter } from "@/lib/templates/chrome";
import { formatPostDate } from "@/lib/post-types";
import { translator } from "@/lib/i18n";
import { requestLocale } from "@/lib/i18n/request";

function plainText(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * One blog post. Drafts 404 like editorial pages: an unpublished URL should be
 * indistinguishable from one that was never created.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) notFound();
  const description = post.excerpt || plainText(post.content).slice(0, 155) || post.title;
  return {
    title: post.title,
    description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      publishedTime: post.published_at ?? undefined,
      modifiedTime: post.updated_at,
      ...(post.cover_url ? { images: [{ url: post.cover_url }] } : {}),
    },
  };
}

export default async function BlogPostRoute({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();
  const [{ data: { user } }, categories, post, site, origin, locale] = await Promise.all([
    supabase.auth.getUser(),
    getCategories(),
    getPublishedPost(slug),
    currentSite(),
    currentOrigin(),
    requestLocale(),
  ]);
  if (!post) notFound();
  const t = translator(locale);

  // schema.org BlogPosting, so search engines read it as an article with a date.
  // Built from our own fields and JSON-encoded, with "<" escaped so no value can
  // close the script tag.
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt || undefined,
    datePublished: post.published_at ?? undefined,
    dateModified: post.updated_at,
    image: post.cover_url ?? undefined,
    mainEntityOfPage: `${origin}/blog/${post.slug}`,
    publisher: { "@type": "Organization", name: site.name },
  }).replace(/</g, "\\u003c");

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <TemplateHeader user={user} categories={categories} />
      <main className="flex-1">
        <article className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <Link href="/blog" className="font-mono text-xs lowercase text-[var(--muted)] hover:text-foreground">
            ← {t("blog.allPosts")}
          </Link>
          {post.published_at && (
            <time dateTime={post.published_at} className="mt-6 block font-mono text-xs lowercase text-[var(--muted)]">
              {formatPostDate(post.published_at, locale)}
            </time>
          )}
          <h1 className="mt-2 text-foreground">{post.title}</h1>
          {post.excerpt && (
            <p className="mt-4 text-lg leading-relaxed text-[var(--muted)]">{post.excerpt}</p>
          )}
          {post.cover_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={post.cover_url}
              alt=""
              className="mt-8 aspect-[16/9] w-full rounded-2xl object-cover"
            />
          )}
          {/* Sanitised on write (lib/page-html), so what is stored is what is
              safe to render. */}
          <div className="page-prose mt-8" dangerouslySetInnerHTML={{ __html: post.content }} />
        </article>
      </main>
      <TemplateFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
    </div>
  );
}
