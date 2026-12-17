import { createPost, deletePost, getPostForEdit, listPosts, savePost } from "@/lib/actions/posts";
import { createPage, deletePage, getPageForEdit, listPages, savePage } from "@/lib/actions/pages";
import { CREATES, DELETES, READS, WRITES, ToolError, bool, int, optStr, str, type Tool } from "../protocol";
import { SITE_ARG, withSite } from "../site";

/**
 * Blog posts (/blog) and editorial pages (/p/[slug]) — both per storefront.
 *
 * The actions take the site from the request; withSite points that at the
 * storefront the call names. Updates are PARTIAL here: the actions save every
 * field at once, so each tool reads the current row and fills in what the AI
 * left out — otherwise "publish this post" would blank its content.
 */

const ID = { type: "string", description: "Its id, from the list tool." } as const;
const HTML = "HTML. Sanitised on save: anything unsafe (scripts and the like) is stripped.";

function unwrap<T extends { ok: boolean; error?: string }>(r: T): T {
  if (!r.ok) throw new ToolError(r.error ?? "Gagal.");
  return r;
}

export const contentTools: Tool[] = [
  {
    name: "posts_list",
    title: "List blog posts",
    description: "Every blog post of a storefront, drafts included, newest first.",
    inputSchema: { type: "object", properties: { site: SITE_ARG } },
    annotations: READS,
    run: (a) => withSite(a.site, () => listPosts()),
  },
  {
    name: "post_get",
    title: "Read a blog post",
    description: "One blog post in full, including its HTML content.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, id: ID }, required: ["id"] },
    annotations: READS,
    run: (a) =>
      withSite(a.site, async () => {
        const post = await getPostForEdit(str(a, "id"));
        if (!post) throw new ToolError("id: no such post on this site");
        return post;
      }),
  },
  {
    name: "post_create",
    title: "Write a blog post",
    description:
      "Create a blog post. Only title is needed; the slug is made from it unless given. Stays a draft unless published=true.",
    inputSchema: {
      type: "object",
      properties: {
        site: SITE_ARG,
        title: { type: "string" },
        slug: { type: "string", description: "URL part: lowercase letters, digits, hyphens." },
        excerpt: { type: "string", description: "Short summary, up to 300 characters." },
        cover_url: { type: "string", description: "Cover image: an https URL or a /path on the site." },
        content: { type: "string", description: HTML },
        published: { type: "boolean" },
      },
      required: ["title"],
    },
    annotations: CREATES,
    run: (a) =>
      withSite(a.site, async () => {
        const created = await createPost(str(a, "title"));
        if (!created.ok) throw new ToolError(created.error);
        const post = await getPostForEdit(created.id);
        if (!post) throw new ToolError("created, but could not be read back");
        unwrap(
          await savePost({
            id: post.id,
            title: post.title,
            slug: optStr(a, "slug") ?? post.slug,
            excerpt: optStr(a, "excerpt") ?? "",
            coverUrl: optStr(a, "cover_url") ?? "",
            content: optStr(a, "content") ?? "",
            published: bool(a, "published") ?? false,
          }),
        );
        return getPostForEdit(post.id);
      }),
  },
  {
    name: "post_update",
    title: "Edit a blog post",
    description: "Change any fields of a blog post; fields left out keep their value. published=true publishes it.",
    inputSchema: {
      type: "object",
      properties: {
        site: SITE_ARG,
        id: ID,
        title: { type: "string" },
        slug: { type: "string" },
        excerpt: { type: "string" },
        cover_url: { type: "string", description: "Empty string removes the cover." },
        content: { type: "string", description: HTML },
        published: { type: "boolean" },
      },
      required: ["id"],
    },
    annotations: WRITES,
    run: (a) =>
      withSite(a.site, async () => {
        const post = await getPostForEdit(str(a, "id"));
        if (!post) throw new ToolError("id: no such post on this site");
        unwrap(
          await savePost({
            id: post.id,
            title: optStr(a, "title") ?? post.title,
            slug: optStr(a, "slug") ?? post.slug,
            excerpt: optStr(a, "excerpt") ?? post.excerpt ?? "",
            coverUrl: optStr(a, "cover_url") ?? post.cover_url ?? "",
            content: optStr(a, "content") ?? post.content ?? "",
            published: bool(a, "published") ?? post.published,
          }),
        );
        return getPostForEdit(post.id);
      }),
  },
  {
    name: "post_delete",
    title: "Delete a blog post",
    description: "Delete a blog post for good. Give its slug as confirm_slug to show you mean this one.",
    inputSchema: {
      type: "object",
      properties: { site: SITE_ARG, id: ID, confirm_slug: { type: "string" } },
      required: ["id", "confirm_slug"],
    },
    annotations: DELETES,
    run: (a) =>
      withSite(a.site, async () => {
        const post = await getPostForEdit(str(a, "id"));
        if (!post) throw new ToolError("id: no such post on this site");
        if (str(a, "confirm_slug") !== post.slug) {
          throw new ToolError(`confirm_slug: this post's slug is "${post.slug}"`);
        }
        unwrap(await deletePost(post.id));
        return { deleted: post.id, slug: post.slug };
      }),
  },

  {
    name: "pages_list",
    title: "List pages",
    description: "Every editorial page of a storefront (shown at /p/<slug> and in the footer), drafts included.",
    inputSchema: { type: "object", properties: { site: SITE_ARG } },
    annotations: READS,
    run: (a) => withSite(a.site, () => listPages()),
  },
  {
    name: "page_get",
    title: "Read a page",
    description: "One editorial page in full, including its HTML content.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, id: ID }, required: ["id"] },
    annotations: READS,
    run: (a) =>
      withSite(a.site, async () => {
        const page = await getPageForEdit(str(a, "id"));
        if (!page) throw new ToolError("id: no such page on this site");
        return page;
      }),
  },
  {
    name: "page_create",
    title: "Create a page",
    description: "Create an editorial page. Only title is needed. Stays a draft unless published=true.",
    inputSchema: {
      type: "object",
      properties: {
        site: SITE_ARG,
        title: { type: "string" },
        slug: { type: "string" },
        content: { type: "string", description: HTML },
        published: { type: "boolean" },
        sort_order: { type: "integer", description: "Footer order, low first." },
      },
      required: ["title"],
    },
    annotations: CREATES,
    run: (a) =>
      withSite(a.site, async () => {
        const created = await createPage(str(a, "title"));
        if (!created.ok) throw new ToolError(created.error);
        const page = await getPageForEdit(created.id);
        if (!page) throw new ToolError("created, but could not be read back");
        unwrap(
          await savePage({
            id: page.id,
            title: page.title,
            slug: optStr(a, "slug") ?? page.slug,
            content: optStr(a, "content") ?? "",
            published: bool(a, "published") ?? false,
            sortOrder: int(a, "sort_order", page.sort_order, -10000, 10000),
          }),
        );
        return getPageForEdit(page.id);
      }),
  },
  {
    name: "page_update",
    title: "Edit a page",
    description: "Change any fields of an editorial page; fields left out keep their value.",
    inputSchema: {
      type: "object",
      properties: {
        site: SITE_ARG,
        id: ID,
        title: { type: "string" },
        slug: { type: "string" },
        content: { type: "string", description: HTML },
        published: { type: "boolean" },
        sort_order: { type: "integer" },
      },
      required: ["id"],
    },
    annotations: WRITES,
    run: (a) =>
      withSite(a.site, async () => {
        const page = await getPageForEdit(str(a, "id"));
        if (!page) throw new ToolError("id: no such page on this site");
        unwrap(
          await savePage({
            id: page.id,
            title: optStr(a, "title") ?? page.title,
            slug: optStr(a, "slug") ?? page.slug,
            content: optStr(a, "content") ?? page.content ?? "",
            published: bool(a, "published") ?? page.published,
            sortOrder: int(a, "sort_order", page.sort_order, -10000, 10000),
          }),
        );
        return getPageForEdit(page.id);
      }),
  },
  {
    name: "page_delete",
    title: "Delete a page",
    description: "Delete an editorial page for good. Give its slug as confirm_slug.",
    inputSchema: {
      type: "object",
      properties: { site: SITE_ARG, id: ID, confirm_slug: { type: "string" } },
      required: ["id", "confirm_slug"],
    },
    annotations: DELETES,
    run: (a) =>
      withSite(a.site, async () => {
        const page = await getPageForEdit(str(a, "id"));
        if (!page) throw new ToolError("id: no such page on this site");
        if (str(a, "confirm_slug") !== page.slug) {
          throw new ToolError(`confirm_slug: this page's slug is "${page.slug}"`);
        }
        unwrap(await deletePage(page.id));
        return { deleted: page.id, slug: page.slug };
      }),
  },
];
