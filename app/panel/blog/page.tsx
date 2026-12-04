import { redirect } from "next/navigation";
import Link from "next/link";
import { PanelSiteFilter } from "@/components/panel-site-filter";
import { requireSiteAdmin } from "@/lib/actions/profiles";
import { listPosts } from "@/lib/actions/posts";
import { PanelPageHeader } from "@/components/panel-page-header";
import { NewPostButton } from "./new-post-button";
import { formatPostDate } from "@/lib/post-types";
import { translator } from "@/lib/i18n";
import { requestLocale } from "@/lib/i18n/request";

/** The storefront's blog posts, drafts included, newest first. */
export default async function BlogIndexPanel() {
  const locale = await requestLocale();
  const t = translator(locale);
  if (!(await requireSiteAdmin())) redirect("/panel");
  const posts = await listPosts();

  return (
    <div className="space-y-6">
      <PanelSiteFilter />
      <PanelPageHeader backHref="/panel" title={t("panel.navBlog")} actions={<NewPostButton />} />

      <p className="text-sm text-[var(--muted)]">{t("panel.blogIntro")}</p>

      {posts.length === 0 ? (
        <p className="rounded-2xl bg-[var(--accent-subtle)] px-6 py-12 text-center text-sm text-[var(--muted)]">
          {t("panel.noPosts")}
        </p>
      ) : (
        <ul className="space-y-2">
          {posts.map((p) => (
            <li key={p.id}>
              <Link
                href={`/panel/blog/${p.id}`}
                className="flex min-h-14 items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 transition-colors hover:bg-[var(--background)]/50"
              >
                {p.cover_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.cover_url} alt="" className="h-10 w-16 shrink-0 rounded-md object-cover" />
                ) : (
                  <span className="h-10 w-16 shrink-0 rounded-md bg-[var(--accent-subtle)]" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{p.title}</span>
                  <span className="mt-0.5 block truncate font-mono text-xs text-[var(--muted)]">
                    /blog/{p.slug}
                    {p.published && p.published_at
                      ? ` · ${t("panel.publishedOn", { date: formatPostDate(p.published_at, locale) })}`
                      : ""}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-md px-2 py-1 text-xs font-medium ${
                    p.published
                      ? "bg-[var(--primary)]/15 text-[var(--primary)]"
                      : "bg-[var(--accent-subtle)] text-[var(--muted)]"
                  }`}
                >
                  {p.published ? t("panel.published") : t("panel.draft")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
