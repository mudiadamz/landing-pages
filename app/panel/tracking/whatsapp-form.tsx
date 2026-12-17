"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { updateWhatsapp } from "@/lib/actions/site-settings";
import { WHATSAPP_MESSAGE_MAX } from "@/lib/whatsapp-config";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";

function SubmitButton() {
  const t = useT();
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="md" loading={pending} disabled={pending} className="hover:opacity-90 disabled:opacity-60">
      {pending ? t("common.saving") : t("common.save")}
    </Button>
  );
}

const INPUT =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-4 py-2.5 text-base sm:text-sm text-foreground placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]";

/**
 * The storefront's WhatsApp number. Rendered only on this admin page (gated by
 * requireSiteAdmin), which is the one place the stored number is opened for
 * display. Uncontrolled inputs: the page renders this with `key={site.id}`.
 */
export function WhatsappForm({
  initialPhone,
  initialMessage,
  siteId,
}: {
  initialPhone: string;
  initialMessage: string;
  siteId: string;
}) {
  const t = useT();
  const [state, formAction] = useActionState(
    async (_prev: { ok: boolean; error?: string } | null, formData: FormData) =>
      updateWhatsapp(
        {
          phone: (formData.get("waPhone") as string) ?? "",
          message: (formData.get("waMessage") as string) ?? "",
        },
        siteId,
      ),
    null,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="waPhone" className="mb-1 block text-sm font-medium text-foreground">
          {t("panel.waPhone")}
        </label>
        <input
          id="waPhone"
          name="waPhone"
          type="tel"
          inputMode="tel"
          defaultValue={initialPhone}
          placeholder="+6281234567890"
          autoComplete="off"
          className={`${INPUT} max-w-xs font-mono`}
        />
        <p className="mt-1 text-xs text-[var(--muted)]">{t("panel.waEmptyHint")}</p>
      </div>
      <div>
        <label htmlFor="waMessage" className="mb-1 block text-sm font-medium text-foreground">
          {t("panel.waMessage")}
        </label>
        <textarea
          id="waMessage"
          name="waMessage"
          rows={2}
          maxLength={WHATSAPP_MESSAGE_MAX}
          defaultValue={initialMessage}
          placeholder={t("panel.waMessagePlaceholder")}
          className={INPUT}
        />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton />
        {state?.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state?.ok && <span className="text-sm text-green-600">{t("common.saved")}</span>}
      </div>
    </form>
  );
}
