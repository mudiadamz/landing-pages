import {
  createLandingPage,
  deleteLandingPage,
  getLandingPageById,
  getLandingPagesForUser,
  setLandingPageFeatured,
  setLandingPagePublished,
  updateLandingPageHtml,
  updateLandingPagePricing,
  updateLandingPageSettings,
} from "@/lib/actions/landing-pages";
import { createClient } from "@/lib/supabase/server";
import { CREATES, DELETES, READS, WRITES, ToolError, bool, optStr, str, type Tool } from "../protocol";
import { SITE_ARG, withSite } from "../site";

/**
 * Products (lp_landing_pages). They belong to the account and to categories, not
 * to a site: `site` on products_list only narrows the list to that storefront's
 * niche, the way the panel's switcher does.
 *
 * The update actions write what they are given, so the AI's `details` object is
 * passed through an ALLOWLIST — the same fields the panel's product form edits,
 * and nothing else (no user_id, no view_count).
 */

/** What updateLandingPagePricing accepts, by JSON type. Anything else is refused by name. */
const DETAIL_FIELDS: Record<string, "number" | "boolean" | "string" | "string[]"> = {
  price: "number",
  price_discount: "number",
  is_free: "boolean",
  purchase_link: "string",
  purchase_type: "string",
  thumbnail_url: "string",
  thumbnail_landscape_url: "string",
  thumbnail_extra_urls: "string[]",
  zip_url: "string",
  story_pdf_url: "string",
  story_pdf_url_dark: "string",
  story_epub_url: "string",
  rating: "number",
  category_id: "string",
  long_description: "string",
  preview_label: "string",
  cta_label: "string",
  cta_note: "string",
  cta_action: "string",
  event_title: "string",
  event_start: "string",
  event_end: "string",
  event_location: "string",
  event_description: "string",
  related_product_ids: "string[]",
  next_product_id: "string",
  bundle_product_ids: "string[]",
  bundle_note: "string",
  available_at: "string",
};

const ENUMS: Record<string, readonly string[]> = {
  purchase_type: ["external", "internal"],
  cta_action: ["checkout", "link", "calendar"],
  preview_type: ["html", "pdf", "link", "epub", "deliverable", "excerpt"],
};

/** Validate `details` against the allowlist; null clears a field. */
export function cleanDetails(raw: unknown): Record<string, unknown> {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw new ToolError("details: must be an object");
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const kind = DETAIL_FIELDS[key];
    if (!kind) {
      throw new ToolError(`details.${key}: not an editable field. Allowed: ${Object.keys(DETAIL_FIELDS).join(", ")}`);
    }
    if (value === null) {
      if (kind === "boolean") throw new ToolError(`details.${key}: must be true or false`);
      out[key] = null;
      continue;
    }
    const ok =
      kind === "string[]"
        ? Array.isArray(value) && value.every((v) => typeof v === "string")
        : typeof value === kind && (kind !== "number" || Number.isFinite(value));
    if (!ok) throw new ToolError(`details.${key}: must be ${kind === "string[]" ? "a list of strings" : `a ${kind}`}`);
    if (ENUMS[key] && !ENUMS[key].includes(value as string)) {
      throw new ToolError(`details.${key}: one of ${ENUMS[key].join(", ")}`);
    }
    out[key] = kind === "string" ? (value as string).trim() || null : value;
  }
  return out;
}

/** A product of this account by id or slug — the actions want the id. */
async function resolveProduct(a: Record<string, unknown>) {
  const ref = str(a, "product");
  let id = ref;
  if (!/^[0-9a-f-]{36}$/i.test(ref)) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("lp_landing_pages")
      .select("id")
      .eq("slug", ref.toLowerCase())
      .maybeSingle();
    if (!data) throw new ToolError(`product: no product with slug "${ref}"`);
    id = data.id as string;
  }
  const row = await getLandingPageById(id);
  if (!row) throw new ToolError(`product: "${ref}" is not one of yours`);
  return row;
}

const PRODUCT = { type: "string", description: "Product id or slug." } as const;

export const productTools: Tool[] = [
  {
    name: "products_list",
    title: "List products",
    description:
      "Your products (newest change first) with price, published and featured state. With site: only those in that storefront's niche.",
    inputSchema: { type: "object", properties: { site: SITE_ARG } },
    annotations: READS,
    run: (a) => withSite(a.site, () => getLandingPagesForUser()),
  },
  {
    name: "product_get",
    title: "Read a product",
    description: "One product in full: every field, including its landing page HTML.",
    inputSchema: { type: "object", properties: { product: PRODUCT }, required: ["product"] },
    annotations: READS,
    run: (a) => resolveProduct(a),
  },
  {
    name: "product_create",
    title: "Create a product",
    description:
      "Create a product as a hidden draft (title, slug, landing page HTML, category). Then use product_update to price and publish it. Your plan's product limit applies.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        slug: { type: "string", description: "URL part: lowercase letters, digits, hyphens." },
        html_content: { type: "string", description: "The landing page shown on /preview/<slug>. May be empty." },
        category_id: { type: "string", description: "From categories_list." },
      },
      required: ["title", "slug"],
    },
    annotations: CREATES,
    run: async (a) => {
      const id = await createLandingPage(
        str(a, "title"),
        str(a, "slug"),
        optStr(a, "html_content") ?? "",
        optStr(a, "category_id") || null,
      );
      return getLandingPageById(id);
    },
  },
  {
    name: "product_update",
    title: "Edit a product",
    description:
      "Change a product. Every part is optional: title, preview settings, html_content, published, featured, and details (price, price_discount, is_free, thumbnail_url, long_description, cta_*, event_*, category_id, …; null clears one). Files are set by URL; uploading is not supported here.",
    inputSchema: {
      type: "object",
      properties: {
        product: PRODUCT,
        title: { type: "string" },
        html_content: { type: "string" },
        preview_type: { type: "string", enum: ["html", "pdf", "link", "epub", "deliverable", "excerpt"] },
        preview_url: { type: "string" },
        preview_url_dark: { type: "string" },
        preview_cut_percent: { type: "number", description: "5–95: how much of a PDF preview to show." },
        published: { type: "boolean", description: "true shows it in the store; false hides it." },
        featured: { type: "boolean", description: "Pin to the front of listings." },
        details: {
          type: "object",
          description: `Any of: ${Object.keys(DETAIL_FIELDS).join(", ")}.`,
          additionalProperties: true,
        },
      },
      required: ["product"],
    },
    annotations: WRITES,
    run: async (a) => {
      const row = await resolveProduct(a);
      const details = cleanDetails(a.details);
      const settings: Parameters<typeof updateLandingPageSettings>[1] = {};
      const title = optStr(a, "title");
      if (title !== undefined) settings.title = title;
      const previewType = optStr(a, "preview_type");
      if (previewType !== undefined) {
        if (!ENUMS.preview_type.includes(previewType)) throw new ToolError(`preview_type: one of ${ENUMS.preview_type.join(", ")}`);
        settings.preview_type = previewType as NonNullable<typeof settings.preview_type>;
      }
      if (a.preview_url !== undefined) settings.preview_url = optStr(a, "preview_url") || null;
      if (a.preview_url_dark !== undefined) settings.preview_url_dark = optStr(a, "preview_url_dark") || null;
      if (a.preview_cut_percent !== undefined) {
        const n = Number(a.preview_cut_percent);
        if (!Number.isFinite(n)) throw new ToolError("preview_cut_percent: a number");
        settings.preview_cut_percent = n;
      }

      const changed: string[] = [];
      if (Object.keys(settings).length) {
        await updateLandingPageSettings(row.id, settings, row.slug);
        changed.push(...Object.keys(settings));
      }
      const html = optStr(a, "html_content");
      if (html !== undefined) {
        await updateLandingPageHtml(row.id, html);
        changed.push("html_content");
      }
      if (Object.keys(details).length) {
        await updateLandingPagePricing(row.id, details);
        changed.push(...Object.keys(details));
      }
      const featured = bool(a, "featured");
      if (featured !== undefined) {
        await setLandingPageFeatured(row.id, featured);
        changed.push("featured");
      }
      // Last, so a product is never shown half-edited.
      const published = bool(a, "published");
      if (published !== undefined) {
        await setLandingPagePublished(row.id, published);
        changed.push("published");
      }
      if (!changed.length) throw new ToolError("nothing to change: give at least one field");
      return { changed, product: await getLandingPageById(row.id) };
    },
  },
  {
    name: "product_delete",
    title: "Delete a product",
    description:
      "Delete a product for good — its page, and it disappears from the store. Give its slug as confirm_slug. Hiding it (product_update published=false) is usually what you want instead.",
    inputSchema: {
      type: "object",
      properties: { product: PRODUCT, confirm_slug: { type: "string" } },
      required: ["product", "confirm_slug"],
    },
    annotations: DELETES,
    run: async (a) => {
      const row = await resolveProduct(a);
      if (str(a, "confirm_slug") !== row.slug) {
        throw new ToolError(`confirm_slug: this product's slug is "${row.slug}"`);
      }
      await deleteLandingPage(row.id);
      return { deleted: row.id, slug: row.slug };
    },
  },
];
