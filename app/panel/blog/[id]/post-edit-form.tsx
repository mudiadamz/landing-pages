"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { savePost, deletePost } from "@/lib/actions/posts";
import { RichEditor, type RichEditorHandle } from "@/app/panel/pages/rich-editor";
import type { BlogPost } from "@/lib/post-types";
import { useT } from "@/lib/i18n/client";

/**
 * The post editor — the editorial-page editor (app/panel/pages) plus what a
 * post has that a page does not: an excerpt for the list and link previews,
 * and a cover image.
 *
 * The cover is a URL, not a file input: images are uploaded once in the Assets
 * library and reused, and this field takes the link from there. (A file input
 * here would have to be a FileUploadCard; a URL field is not one.)
 */
export function PostEditForm({ post }: { post: BlogPost }) {
  const t = useT();
  const router = useRouter();
  const editor = useRef<RichEditorHandle | null>(null);

  const [title, setTitle] = useState(post.title);
  const [slug, setSlug] = useState(post.slug);
  const [excerpt, setExcerpt] = useState(post.excerpt);
  const [coverUrl, setCoverUrl] = useState(post.cover_url ?? "");
  const [published, setPublished] = useState(post.published);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dirty = () => setStatus(null);

  async function save() {
    setSaving(true);
    setError(null);
    setStatus(null);
    const res = await savePost({
      id: post.id,
      title,
      slug,
      excerpt,
      coverUrl,
      // Read out of the editor at save time — the surface is uncontrolled.
      content: editor.current?.getHtml() ?? post.content,
      published,
    });
    setSaving(false);
    if (res.ok) {
      setStatus(t("common.saved"));
      router.refresh();
    } else {
      setError(res.error ?? t("common.failed"));
    }
  }

  async function remove() {
    if (!confirm(t("panel.deletePostConfirm", { title: post.title }))) return;
    const res = await deletePost(post.id);
    if (res.ok) router.push("/panel/blog");
    else setError(res.error ?? t("common.failed"));
  }

  const input =
    "w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[var(--ring)]";
  const label = "mb-1.5 block text-sm font-medium text-foreground";
  const hint = "mt-1 text-xs text-[var(--muted)]";

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="post-title">{t("panel.title")}</label>
          <input id="post-title" className={input} value={title} maxLength={160}
                 onChange={(e) => { setTitle(e.target.value); dirty(); }} />
        </div>
        <div>
          <label className={label} htmlFor="post-slug">{t("panel.url")}</label>
          <div className="flex items-center gap-2">
            <span className="shrink-0 font-mono text-sm text-[var(--muted)]">/blog/</span>
            <input id="post-slug" className={input} value={slug}
                   onChange={(e) => { setSlug(e.target.value); dirty(); }} />
          </div>
        </div>
      </div>

      <div>
        <label className={label} htmlFor="post-excerpt">{t("panel.excerpt")}</label>
        <textarea id="post-excerpt" className={`${input} min-h-20`} value={excerpt} maxLength={300} rows={2}
                  onChange={(e) => { setExcerpt(e.target.value); dirty(); }} />
        <p className={hint}>{t("panel.excerptHint")} · {excerpt.length}/300</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
        <div>
          <label className={label} htmlFor="post-cover">{t("panel.coverUrl")}</label>
          <input id="post-cover" className={input} value={coverUrl} inputMode="url" placeholder="https://…"
                 onChange={(e) => { setCoverUrl(e.target.value); dirty(); }} />
          <p className={hint}>{t("panel.coverHint")}</p>
        </div>
        {coverUrl.trim() && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl.trim()} alt="" className="h-24 w-40 rounded-lg border border-[var(--border)] object-cover sm:mt-7" />
        )}
      </div>

      <RichEditor initialHtml={post.content} editorRef={editor} onDirty={dirty} />

      <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={published}
               onChange={(e) => { setPublished(e.target.checked); dirty(); }}
               className="h-4 w-4 rounded border-[var(--border)] accent-[var(--primary)]" />
        {t("panel.publish")}
      </label>

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-4">
        <Button type="button" size="md" onClick={save} disabled={saving}>
          {saving ? t("common.saving") : t("common.save")}
        </Button>
        {post.published && (
          <a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer"
             className="text-sm text-[var(--muted)] hover:text-foreground">{t("panel.viewPost")} ↗</a>
        )}
        <button type="button" onClick={remove}
                className="ml-auto text-sm text-[var(--muted)] transition-colors hover:text-red-500">
          {t("panel.deletePost")}
        </button>
        {status && <span className="text-sm text-green-600 dark:text-green-400">{status}</span>}
        {error && <span className="text-sm text-red-500 dark:text-red-400">{error}</span>}
      </div>
    </div>
  );
}
