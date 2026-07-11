// Sistem mailleri TEK kapıdan çıkar: şablon (admin'de düzenlenmişse o, değilse varsayılan)
// + {{degisken}} doldurma + marka çerçevesi + platform SMTP. Best-effort çağrılmalı —
// mail hatası iş akışını (kayıt, ödeme) asla bozmamalı.
import { getMailTemplate, getPlatformSettings } from "@velocity/db";
import { mailMetaByKey, renderMailVars, wrapMailLayout } from "./mail-templates";
import { sendMail } from "./mailer";

export async function sendTemplateMail(
  key: string,
  to: string,
  vars: Record<string, string | number | null | undefined>,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const meta = mailMetaByKey(key);
    if (!meta) return { ok: false, error: `Bilinmeyen şablon: ${key}` };
    const [tpl, settings] = await Promise.all([
      getMailTemplate(key).catch(() => undefined),
      getPlatformSettings().catch(() => null),
    ]);
    if (tpl && tpl.isActive === false) return { ok: false, error: "Şablon pasif" }; // admin kapatmış → gönderme
    const siteName = settings?.siteName || "Velocity";
    const allVars = { siteAdi: siteName, ...vars };
    const subject = renderMailVars(tpl?.subject || meta.defaultSubject, allVars);
    const body = renderMailVars(tpl?.bodyHtml?.trim() ? tpl.bodyHtml : meta.defaultHtml, allVars);
    await sendMail({ to, subject, html: wrapMailLayout(body, siteName) });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
