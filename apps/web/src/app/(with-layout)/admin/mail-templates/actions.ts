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
  try {
    // Test gönderimi gerçek akışla AYNI yoldan geçer (şablon + örnek değişkenler + marka çerçevesi).
    const { sendTemplateMail } = await import("@/lib/mail-send");
    const sample: Record<string, string> = {
      ad: "Örnek Kullanıcı", sirket: "Örnek Ticaret A.Ş.", paket: "Pro Paket", tutar: "1.499,00",
      donemSonu: new Date(Date.now() + 30 * 86_400_000).toLocaleDateString("tr-TR"), kalanGun: "7",
      ekSure: "7", hata: "Kart limiti yetersiz (örnek)", panelLink: "#", odemeLink: "#",
      yenilemeLink: "#", onayLink: "#", sifirlamaLink: "#",
    };
    const r = await sendTemplateMail(key || (meta?.key ?? "welcome"), to, sample);
    if (!r.ok) return { ok: false, error: r.error === "SMTP_NOT_CONFIGURED" ? "SMTP ayarlanmamış (Genel Ayarlar → Mail)." : (r.error ?? "Gönderim başarısız") };
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    return { ok: false, error: msg === "SMTP_NOT_CONFIGURED" ? "SMTP ayarlanmamış (Genel Ayarlar → Mail)." : `Gönderim başarısız: ${msg}` };
  }
}
