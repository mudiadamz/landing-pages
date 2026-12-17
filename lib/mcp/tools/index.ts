import type { ServerInfo, Tool } from "../protocol";
import { productTools } from "./products";
import { contentTools } from "./content";
import { siteTools } from "./site";

export const MCP_SERVER: ServerInfo = {
  name: "landing-pages",
  title: "ADM.UIUX panel",
  version: "1.0.0",
  instructions: [
    "The ADM.UIUX panel: products, blog posts, editorial pages, categories, storefronts and their settings.",
    "One deployment serves several storefronts (domains). Per-storefront tools take `site` (a domain or id from sites_list); leave it out for the main site.",
    "Products and categories are shared across storefronts; a storefront shows the products in its niche categories.",
    "Changes go live at once. New products, posts and pages start as hidden drafts until published=true.",
    "Deletes are permanent and ask for the item's slug (or domain) as confirmation; prefer hiding (published=false, active=false) when unsure.",
    "Images and files are set by URL; this server does not upload files.",
  ].join("\n"),
};

export const MCP_TOOLS: Tool[] = [...siteTools, ...productTools, ...contentTools];
