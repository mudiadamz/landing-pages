import {
  createSite,
  deleteSite,
  getSites,
  updateSiteDomain,
  updateSiteProfile,
} from "@/lib/actions/sites";
import {
  createCategory,
  deleteCategory,
  getAdminCategories,
  updateCategory,
} from "@/lib/actions/categories";
import * as S from "@/lib/actions/site-settings";
import { readStoredWhatsapp } from "@/lib/whatsapp-store";
import { openPhone } from "@/lib/whatsapp-secret";
import { displayWhatsappPhone } from "@/lib/whatsapp-config";
import { currentSiteId } from "@/lib/site-resolve";
import { CREATES, DELETES, READS, WRITES, ToolError, bool, int, optStr, str, type Tool } from "../protocol";
import { SITE_ARG, withSite } from "../site";

/**
 * Storefronts, the shared category tree, and each storefront's settings.
 */

function unwrap<T extends { ok: boolean; error?: string }>(r: T): T {
  if (!r.ok) throw new ToolError(r.error ?? "Gagal.");
  return r;
}

/* ---- settings: one getter/setter pair per lp_site_settings key ---- */

type Setting = {
  about: string;
  get: (siteId: string) => Promise<unknown>;
  set: (value: unknown, siteId: string) => Promise<{ ok: boolean; error?: string }>;
};

/* The setters normalise and validate their input themselves; the casts only
 * hand them the merged object. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const SETTINGS: Record<string, Setting> = {
  hero: { about: "Homepage hero: headline, text, image, buttons.", get: S.getHero, set: (v, id) => S.updateHero(v as any, id) },
  content: { about: "Homepage and footer copy (founder, about, sections).", get: S.getSiteContent, set: (v, id) => S.updateSiteContent(v as any, id) },
  legal: { about: "Privacy, terms and refund pages (HTML bodies).", get: S.getLegalContent, set: (v, id) => S.updateLegalContent(v as any, id) },
  hiring: { about: "Hiring ad and its test questions; enabled=false hides /hiring.", get: S.getHiringContent, set: (v, id) => S.updateHiringContent(v as any, id) },
  social: { about: "Social profile URLs.", get: S.getSocialUrls, set: (v, id) => S.updateSocialUrls(v as any, id) },
  other_links: { about: "Extra external links (a list).", get: S.getOtherLinks, set: (v, id) => S.updateOtherLinks(v as any, id) },
  custom_js: { about: "Custom JavaScript injected on every public page (a string).", get: S.getCustomJs, set: (v, id) => S.updateCustomJs(v as any, id) },
  tracking: { about: "Google Tag Manager id and the Tawk.to chat ids.", get: S.getTracking, set: (v, id) => S.updateTracking(v as any, id) },
  popup: { about: "Promo popup banner.", get: S.getPopupBanner, set: (v, id) => S.updatePopupBanner(v as any, id) },
  plan_prices: { about: "Monthly price per plan tier.", get: S.getPlanPrices, set: (v, id) => S.updatePlanPrices(v as any, id) },
  plan_limits: { about: "Per-plan limit overrides.", get: S.getPlanLimits, set: (v, id) => S.updatePlanLimits(v as any, id) },
  plan_meta: { about: "Plan names, descriptions, which tiers are shown; enabled=false stops tier sales.", get: S.getPlanMeta, set: (v, id) => S.updatePlanMeta(v as any, id) },
  whatsapp: {
    about: "Floating WhatsApp button: { phone, message }. Empty phone removes the button.",
    get: async (id) => {
      const stored = await readStoredWhatsapp(id);
      const phone = openPhone(stored.phone);
      return { phone: displayWhatsappPhone(phone), message: stored.message, on: !!phone };
    },
    set: (v, id) => {
      const o = (v ?? {}) as { phone?: unknown; message?: unknown };
      return S.updateWhatsapp({ phone: String(o.phone ?? ""), message: String(o.message ?? "") }, id);
    },
  },
};
/* eslint-enable @typescript-eslint/no-explicit-any */

const KEY = {
  type: "string",
  enum: Object.keys(SETTINGS),
  description: Object.entries(SETTINGS)
    .map(([k, s]) => `${k}: ${s.about}`)
    .join(" "),
} as const;

/** An object setting merges what was given over what is stored; anything else is replaced. */
export function mergeSetting(current: unknown, patch: unknown): unknown {
  const isObj = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);
  return isObj(current) && isObj(patch)
    ? { ...(current as Record<string, unknown>), ...(patch as Record<string, unknown>) }
    : patch;
}

export const siteTools: Tool[] = [
  {
    name: "sites_list",
    title: "List storefronts",
    description: "Every storefront (domain) with its id, name, template, palette, niche categories and active state.",
    inputSchema: { type: "object", properties: {} },
    annotations: READS,
    run: () => getSites(),
  },
  {
    name: "site_create",
    title: "Add a storefront",
    description: "Add a storefront domain. The domain's DNS must point here before it serves.",
    inputSchema: {
      type: "object",
      properties: { host: { type: "string", description: "e.g. resepku.com" }, name: { type: "string" } },
      required: ["host", "name"],
    },
    annotations: CREATES,
    run: async (a) => unwrap(await createSite({ host: str(a, "host"), name: str(a, "name") })),
  },
  {
    name: "site_update",
    title: "Edit a storefront",
    description:
      "Change a storefront's domain/active state and/or its profile (name, tagline, description, category_ids, template, palette, locale, logo_url, logo_url_dark, icon_url). Fields left out keep their value.",
    inputSchema: {
      type: "object",
      properties: {
        site: { ...SITE_ARG, description: "The storefront to change: domain or id." },
        host: { type: "string" },
        active: { type: "boolean" },
        name: { type: "string" },
        tagline: { type: "string" },
        description: { type: "string" },
        category_ids: { type: "array", items: { type: "string" } },
        template: { type: "string" },
        palette: { type: "string" },
        locale: { type: "string" },
        logo_url: { type: "string" },
        logo_url_dark: { type: "string" },
        icon_url: { type: "string" },
      },
      required: ["site"],
    },
    annotations: WRITES,
    run: async (a) => {
      const ref = str(a, "site");
      const sites = await getSites();
      const site = sites.find((s) => s.id === ref || s.host === ref.toLowerCase());
      if (!site) throw new ToolError(`site: unknown. Known: ${sites.map((s) => s.host).join(", ")}`);
      const changed: string[] = [];

      const host = optStr(a, "host");
      const active = bool(a, "active");
      if (host !== undefined || active !== undefined) {
        unwrap(await updateSiteDomain(site.id, { host: host ?? site.host, active: active ?? site.active }));
        changed.push("domain");
      }
      const profileKeys = ["name", "tagline", "description", "category_ids", "template", "palette", "locale", "logo_url", "logo_url_dark", "icon_url"];
      if (profileKeys.some((k) => a[k] !== undefined)) {
        if (a.category_ids !== undefined && !(Array.isArray(a.category_ids) && a.category_ids.every((c) => typeof c === "string"))) {
          throw new ToolError("category_ids: a list of category ids");
        }
        unwrap(
          await updateSiteProfile(site.id, {
            name: optStr(a, "name") ?? site.name,
            tagline: optStr(a, "tagline") ?? site.tagline ?? "",
            description: optStr(a, "description") ?? site.description ?? "",
            categoryIds: (a.category_ids as string[] | undefined) ?? site.category_ids ?? [],
            template: optStr(a, "template") ?? site.template,
            palette: optStr(a, "palette") ?? site.palette,
            locale: optStr(a, "locale") ?? site.locale,
            logoUrl: optStr(a, "logo_url") ?? site.logo_url ?? "",
            logoUrlDark: optStr(a, "logo_url_dark") ?? site.logo_url_dark ?? "",
            iconUrl: optStr(a, "icon_url") ?? site.icon_url ?? "",
          }),
        );
        changed.push("profile");
      }
      if (!changed.length) throw new ToolError("nothing to change");
      const after = (await getSites()).find((s) => s.id === site.id);
      return { changed, site: after };
    },
  },
  {
    name: "site_delete",
    title: "Delete a storefront",
    description:
      "Delete a storefront and everything that belongs only to it (its settings, blog posts, pages). Not the main site. Give its domain as confirm_host. Setting active=false is the reversible alternative.",
    inputSchema: {
      type: "object",
      properties: { site: SITE_ARG, confirm_host: { type: "string" } },
      required: ["site", "confirm_host"],
    },
    annotations: DELETES,
    run: async (a) => {
      const ref = str(a, "site");
      const site = (await getSites()).find((s) => s.id === ref || s.host === ref.toLowerCase());
      if (!site) throw new ToolError("site: unknown");
      if (str(a, "confirm_host").toLowerCase() !== site.host) {
        throw new ToolError(`confirm_host: this storefront is "${site.host}"`);
      }
      unwrap(await deleteSite(site.id));
      return { deleted: site.id, host: site.host };
    },
  },

  {
    name: "categories_list",
    title: "List categories",
    description: "The product category tree (shared by every storefront): id, name, slug, sort_order, icon, parent_id.",
    inputSchema: { type: "object", properties: {} },
    annotations: READS,
    run: () => getAdminCategories(),
  },
  {
    name: "category_create",
    title: "Create a category",
    description: "Add a product category; parent_id makes it a sub-category.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        slug: { type: "string" },
        sort_order: { type: "integer" },
        icon: { type: "string" },
        parent_id: { type: "string" },
      },
      required: ["name", "slug"],
    },
    annotations: CREATES,
    run: async (a) =>
      unwrap(
        await createCategory(
          str(a, "name"),
          str(a, "slug"),
          int(a, "sort_order", 0, -10000, 10000),
          optStr(a, "icon") || "default",
          optStr(a, "parent_id") || null,
        ),
      ),
  },
  {
    name: "category_update",
    title: "Edit a category",
    description: "Change a category; fields left out keep their value.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        slug: { type: "string" },
        sort_order: { type: "integer" },
        icon: { type: "string" },
        parent_id: { type: ["string", "null"], description: "null or empty makes it top-level." },
      },
      required: ["id"],
    },
    annotations: WRITES,
    run: async (a) => {
      const cat = (await getAdminCategories()).find((c) => c.id === str(a, "id"));
      if (!cat) throw new ToolError("id: no such category");
      return unwrap(
        await updateCategory(
          cat.id,
          optStr(a, "name") ?? cat.name,
          optStr(a, "slug") ?? cat.slug,
          int(a, "sort_order", cat.sort_order, -10000, 10000),
          optStr(a, "icon") ?? cat.icon,
          a.parent_id === undefined ? cat.parent_id : optStr(a, "parent_id") || null,
        ),
      );
    },
  },
  {
    name: "category_delete",
    title: "Delete a category",
    description: "Delete a category. Give its slug as confirm_slug.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, confirm_slug: { type: "string" } },
      required: ["id", "confirm_slug"],
    },
    annotations: DELETES,
    run: async (a) => {
      const cat = (await getAdminCategories()).find((c) => c.id === str(a, "id"));
      if (!cat) throw new ToolError("id: no such category");
      if (str(a, "confirm_slug") !== cat.slug) throw new ToolError(`confirm_slug: this category is "${cat.slug}"`);
      unwrap(await deleteCategory(cat.id));
      return { deleted: cat.id, slug: cat.slug };
    },
  },

  {
    name: "settings_get",
    title: "Read a storefront setting",
    description: "Read one settings group of a storefront, as stored.",
    inputSchema: { type: "object", properties: { site: SITE_ARG, key: KEY }, required: ["key"] },
    annotations: READS,
    run: (a) =>
      withSite(a.site, async () => {
        const setting = SETTINGS[str(a, "key")];
        if (!setting) throw new ToolError(`key: one of ${Object.keys(SETTINGS).join(", ")}`);
        return setting.get(await currentSiteId());
      }),
  },
  {
    name: "settings_update",
    title: "Change a storefront setting",
    description:
      "Change one settings group. For an object setting, value is merged over what is stored, so give only what changes; a list or string replaces it. Read it first with settings_get to see its shape.",
    inputSchema: {
      type: "object",
      properties: {
        site: SITE_ARG,
        key: KEY,
        value: { description: "The new value, or the fields to change." },
      },
      required: ["key", "value"],
    },
    annotations: WRITES,
    run: (a) =>
      withSite(a.site, async () => {
        const key = str(a, "key");
        const setting = SETTINGS[key];
        if (!setting) throw new ToolError(`key: one of ${Object.keys(SETTINGS).join(", ")}`);
        if (a.value === undefined) throw new ToolError("value: wajib diisi");
        const siteId = await currentSiteId();
        const next = mergeSetting(await setting.get(siteId), a.value);
        unwrap(await setting.set(next, siteId));
        return { key, value: await setting.get(siteId) };
      }),
  },
];
