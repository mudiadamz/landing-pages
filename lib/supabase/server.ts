import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { actingClient } from "./request-identity";

type CookieStore = Awaited<ReturnType<typeof cookies>>;

function cookieClient(cookieStore: CookieStore) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Ignore in Server Components
          }
        },
      },
    }
  );
}

export async function createClient(): Promise<ReturnType<typeof cookieClient>> {
  // A non-browser caller (the MCP endpoint) acting as a signed-in account. See
  // ./request-identity.ts — same user, same RLS, just not from a cookie.
  const acting = actingClient();
  if (acting) return acting as unknown as ReturnType<typeof cookieClient>;
  return cookieClient(await cookies());
}
