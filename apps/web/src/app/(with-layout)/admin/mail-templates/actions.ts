"use server";
import { redirect } from "next/navigation";
import { upsertMailTemplate, getMailTemplate } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { mailMetaByKey } from "@/lib/mail-templates";

export async function saveMailTemplate(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const key = String(formData.get("key") ?? "");
  const meta = mailMetaByKey(key);
  if (!meta) throw new Error("INVALID_KEY");
  await upsertMailTemplate({
    key,
    name: meta.label,
    subject: String(formData.get("subject") ?? "").trim() || meta.defaultSubject,
    bodyHtml: String(formData.get("bodyHtml") ?? ""),
    isActive: formData.get("isActive") === "on",
  });
  redirect("/admin/mail-templates");
}

export async function sendTestEmail(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  await requirePlatformAdmin();
  const to = String(formData.get("to") ?? "").trim();
  const key = String(formData.get("key") ?? "");
  if (!to) return { ok: false, error: "Alıcı adresi gerekli." };
  const meta = mailMetaByKey(key);
  const tpl = await getMailTemplate(key);
  const subject = tpl?.subject || meta?.defaultSubject || "Velocity test";
  const html = tpl?.bodyHtml || "<p>Velocity test e-postası.</p>";
  try {
    const { sendMail } = await import("@/lib/mailer");
    await sendMail({ to, subject: `[TEST] ${subject}`, html });
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    return { ok: false, error: msg === "SMTP_NOT_CONFIGURED" ? "SMTP ayarlanmamış (Genel Ayarlar → Mail)." : `Gönderim başarısız: ${msg}` };
  }
}
