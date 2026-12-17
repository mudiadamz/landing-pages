/**
 * Worker entry (wrangler.jsonc → main): normalize the proxy headers, then hand
 * off to the worker @opennextjs/cloudflare generates.
 *
 * Why the headers cannot pass through as sent: cloudflare/proxy-headers.mjs.
 *
 * Plain .mjs on purpose: `.open-next/worker.js` only exists after
 * `pnpm cf:build`, and wrangler bundles this file after that step — TypeScript
 * would have nothing to resolve the import against before it.
 */
import openNext from "../.open-next/worker.js";
import { withTrustedProxyHeaders } from "./proxy-headers.mjs";
import { wwwRedirect } from "./www-redirect.mjs";

// Durable Object classes the generated worker declares; unused by our config
// (open-next.config.ts), re-exported because wrangler expects the entry to
// carry whatever the generated worker exports.
export {
  DOQueueHandler,
  DOShardedTagCache,
  BucketCachePurge,
} from "../.open-next/worker.js";

const worker = {
  /**
   * @param {Request} request
   * @param {unknown} env
   * @param {unknown} ctx
   */
  fetch(request, env, ctx) {
    return wwwRedirect(request) ?? openNext.fetch(withTrustedProxyHeaders(request), env, ctx);
  },
};

export default worker;
