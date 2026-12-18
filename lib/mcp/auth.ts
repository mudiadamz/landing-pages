import { createHash, timingSafeEqual } from "node:crypto";
import { createClient as createSupabaseJS, type SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Who may use the MCP endpoint, and as whom it then acts.
 *
 * One owner, set in the environment (Adam's choice: "only me"):
 *   MCP_TOKEN_SHA256 — hex SHA-256 of the bearer token. The token itself is
 *                      stored nowhere on the server; a leaked env dump does not
 *                      hand out a working token.
 *   MCP_USER_EMAIL   — the account every tool call acts as. Gates still run
 *                      (requireAdmin and friends) — the token decides WHO, the
 *                      account's own standing decides WHAT.
 * Either unset → the endpoint answers 503 and does nothing: optional by default,
 * like every other integration here.
 *
 * Acting as the account means a REAL Supabase session, so auth.getUser(), RLS and
 * every gate see exactly what the panel sees. It is made with the admin API
 * (generateLink → verifyOtp: no email is sent) and kept in memory until shortly
 * before it expires, so a busy agent signs in about once an hour per instance.
 */

export function mcpConfigured(): boolean {
  return !!process.env.MCP_TOKEN_SHA256 && !!process.env.MCP_USER_EMAIL;
}

export function sha256Hex(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

/** Does this Authorization header carry the owner's token? Constant-time. */
export function tokenMatches(authorization: string | null, expectedHex = process.env.MCP_TOKEN_SHA256): boolean {
  if (!authorization || !expectedHex) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  if (!m || m[1].length < 32) return false;
  const got = Buffer.from(sha256Hex(m[1]), "hex");
  const want = Buffer.from(expectedHex.trim().toLowerCase(), "hex");
  return got.length === want.length && want.length === 32 && timingSafeEqual(got, want);
}

type Signed = { email: string; client: SupabaseClient; expiresAt: number };
let signed: Signed | null = null;
let signing: Promise<Signed> | null = null;

/** Re-sign this long before the access token runs out. */
const MARGIN_MS = 5 * 60 * 1000;

/**
 * A new magic link replaces the account's previous one, so two isolates signing
 * in at once (parallel tool calls landing on cold Workers isolates) cancel each
 * other: the loser's verifyOtp says "Email link is invalid or has expired".
 * Such a loser simply asks for a fresh link, after a random pause that lets the
 * winner finish first.
 */
const SIGN_IN_TRIES = 4;

function linkWasReplaced(e: unknown): boolean {
  return e instanceof Error && /invalid or has expired/i.test(e.message);
}

async function signIn(email: string): Promise<Signed> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await signInOnce(email);
    } catch (e) {
      if (attempt >= SIGN_IN_TRIES || !linkWasReplaced(e)) throw e;
      await new Promise((r) => setTimeout(r, 150 * attempt + Math.random() * 250));
    }
  }
}

async function signInOnce(email: string): Promise<Signed> {
  const admin = createAdminClient();
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const hashed = link?.properties?.hashed_token;
  if (linkError || !hashed) {
    throw new Error(`MCP sign-in: no link for the configured account (${linkError?.message ?? "no token"})`);
  }
  const client = createSupabaseJS(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
  const { data, error } = await client.auth.verifyOtp({ type: "magiclink", token_hash: hashed });
  if (error || !data.session) {
    throw new Error(`MCP sign-in failed: ${error?.message ?? "no session"}`);
  }
  return { email, client, expiresAt: (data.session.expires_at ?? 0) * 1000 };
}

/** A client signed in as MCP_USER_EMAIL, reused while it is fresh. */
export async function ownerClient(): Promise<SupabaseClient> {
  const email = process.env.MCP_USER_EMAIL!.trim().toLowerCase();
  if (signed && signed.email === email && Date.now() < signed.expiresAt - MARGIN_MS) {
    return signed.client;
  }
  // One sign-in at a time: parallel tool calls on a cold instance share it.
  signing ??= signIn(email).finally(() => {
    signing = null;
  });
  signed = await signing;
  return signed.client;
}
