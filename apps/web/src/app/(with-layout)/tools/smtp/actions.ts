"use server";
import { getSmtpSettings, saveSmtpSettings, type SmtpSettingsRow, type SmtpSettingsInput } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { sendTenantMail } from "@/lib/mailer";

export async function getSmtp(): Promise<SmtpSettingsRow | null> {
  const tid = await currentTenantId();
  return tid ? getSmtpSettings(tid) : null;
}

export async function saveSmtp(input: SmtpSettingsInput): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (input.active && !input.host.trim()) return { ok: false, error: "Sunucu (host) gerekli." };
  try { await saveSmtpSettings(tid, { ...input, host: input.host.trim() }); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kaydedilmiş ayarlarla test maili gönderir (önce Kaydet gerekir). */
export async function sendSmtpTest(to: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!to.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to.trim())) return { ok: false, error: "Geçerli bir e-posta girin." };
  try {
    await sendTenantMail(tid, {
      to: to.trim(),
      subject: "Velocity SMTP test",
      html: "<p>Bu bir <strong>Velocity</strong> SMTP test e-postasıdır. Bu maili aldıysanız SMTP ayarlarınız çalışıyor. ✅</p>",
    });
    return { ok: true };
  } catch (e) {
    const m = (e as Error).message;
    if (m === "SMTP_NOT_CONFIGURED") return { ok: false, error: "SMTP ayarları eksik — önce doldurup kaydedin." };
    if (m === "SMTP_INACTIVE") return { ok: false, error: "SMTP pasif — 'Aktif'i açıp kaydedin." };
    return { ok: false, error: "Gönderilemedi: " + m };
  }
}
