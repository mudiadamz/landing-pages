import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Who a request is acting as — and for which storefront — when it is not a
 * browser with a session cookie on that storefront's domain.
 *
 * Every gate in lib/actions (requireAdmin, requireSiteAdmin, …) asks
 * `createClient()` from ./server for the signed-in user, and that client reads
 * the auth cookie. The MCP endpoint (app/api/mcp) has no cookie — it has a bearer
 * token — so it signs that token's account in, then runs each tool inside
 * `actAs({ client }, …)`. Inside it, `createClient()` hands back that client, and
 * the actions' own gates, RLS and cache invalidation apply unchanged.
 *
 * The storefront: actions that work on "this site" take it from the request
 * host (currentSite) or the panel's scope cookie (editingSite). An MCP call
 * arrives on the canonical host with no cookie, so a tool that names a site
 * sets `site` here and lib/site-resolve.ts answers with it instead. The site is
 * still checked there against what this account may open.
 *
 * Scoped to the async call, not to the module: a concurrent page render on the
 * same server instance still gets its own cookie client and its own host.
 */
export type ActingIdentity = {
  client: SupabaseClient;
  site?: { id: string; host: string };
};

const store = new AsyncLocalStorage<ActingIdentity>();

export function actAs<T>(identity: ActingIdentity, run: () => Promise<T>): Promise<T> {
  return store.run(identity, run);
}

/** The client the current call is acting as, or undefined for a normal cookie request. */
export function actingClient(): SupabaseClient | undefined {
  return store.getStore()?.client;
}

/** The storefront the current call targets, if it named one. */
export function actingSite(): { id: string; host: string } | undefined {
  return store.getStore()?.site;
}
