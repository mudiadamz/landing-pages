import { unstable_cache } from "next/cache";
import { createClient as createSupabaseJS } from "@supabase/supabase-js";
import { normalizeWhatsappMessage } from "@/lib/whatsapp-config";

/**
 * Reading the WhatsApp button's settings (lp_site_settings key "whatsapp").
 *
 * Deliberately NOT in lib/actions/site-settings.ts: every export of a
 * "use server" module is a server action any browser can call, and a reader
 * that returns the number would be exactly the endpoint the button exists to
 * avoid. What is exported here returns the SEALED value; opening it is
 * lib/whatsapp-secret.ts, called only by server code that has a reason to.
 */

export const WHATSAPP_SETTINGS_KEY = "whatsapp";
export const WHATSAPP_CACHE_TAG = "whatsapp-config";

export type StoredWhatsapp = {
  /** Sealed number (lib/whatsapp-secret.ts) — "" when the button is off. */
  phone: string;
  /** Opener pre-typed into the chat. */
  message: string;
};

export const EMPTY_WHATSAPP: StoredWhatsapp = { phone: "", message: "" };

export function normalizeStoredWhatsapp(raw: unknown): StoredWhatsapp {
  const obj = (raw ?? {}) as Record<string, unknown>;
  return {
    phone: typeof obj.phone === "string" ? obj.phone.slice(0, 500) : "",
    message: normalizeWhatsappMessage(obj.message),
  };
}

/**
 * Per storefront; the site id is an argument because a cached function must not
 * read headers (docs/architecture.md). Same anon read as the tracking settings —
 * the row is public, which is why the number in it is sealed.
 */
export const readStoredWhatsapp = unstable_cache(
  async (siteId: string): Promise<StoredWhatsapp> => {
    try {
      const supabase = createSupabaseJS(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      );
      const { data } = await supabase
        .from("lp_site_settings")
        .select("value")
        .eq("site_id", siteId)
        .eq("key", WHATSAPP_SETTINGS_KEY)
        .maybeSingle();
      return data?.value ? normalizeStoredWhatsapp(JSON.parse(data.value as string)) : EMPTY_WHATSAPP;
    } catch {
      return EMPTY_WHATSAPP;
    }
  },
  ["whatsapp-config"],
  { revalidate: 120, tags: [WHATSAPP_CACHE_TAG] },
);
