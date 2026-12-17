import { actAs, actingClient } from "@/lib/supabase/request-identity";
import { listMemberSites, normalizeHost, type Site } from "@/lib/site-resolve";
import { ToolError } from "./protocol";

/** The `site` argument every per-storefront tool takes, as JSON Schema. */
export const SITE_ARG = {
  type: "string",
  description:
    "Storefront: its domain (e.g. admuiux.com) or id from sites_list. Leave out for the main (canonical) site.",
} as const;

/**
 * Run `run` as the storefront `ref` names — so actions that read "this site"
 * from the host or the panel cookie read that one instead.
 *
 * Resolved against the sites this account may open (listMemberSites — the same
 * list the panel switcher offers), never trusted as given. An inactive site is
 * refused: currentSite() falls back to the canonical one for those, so a write
 * meant for a parked domain would silently land on the main site.
 */
export async function withSite<T>(ref: unknown, run: (site: Site | null) => Promise<T>): Promise<T> {
  const wanted = typeof ref === "string" ? ref.trim() : "";
  if (!wanted) return run(null);

  const client = actingClient();
  if (!client) throw new ToolError("site: no signed-in account to resolve it for");

  const sites = await listMemberSites();
  const host = normalizeHost(wanted);
  const site = sites.find((s) => s.id === wanted || s.host === host);
  if (!site) {
    throw new ToolError(
      `site: "${wanted}" is not one of yours. Known: ${sites.map((s) => s.host).join(", ") || "(none)"}`,
    );
  }
  if (!site.active) {
    throw new ToolError(`site: ${site.host} is switched off; turn it on first (site_update active=true).`);
  }
  return actAs({ client, site: { id: site.id, host: site.host } }, () => run(site));
}
