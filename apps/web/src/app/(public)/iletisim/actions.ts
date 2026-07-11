"use server";
// İletişim formu: platform SMTP'siyle platform iletişim adresine mail atar.
import { getPlatformSettings } from "@velocity/db";
import { sendMail } from "@/lib/mailer";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function sendContactMessage(input: { name: string; email: string; phone?: string; subject?: string; message: string; website?: string }): Promise<{ ok: boolean; error?: string }> {
  // Honeypot: botlar gizli "website" alanını doldurur — sessizce başarılı dön.
  if (input.website?.trim()) return { ok: true };
  const name = (input.name ?? "").trim(), email = (input.email ?? "").trim(), message = (input.message ?? "").trim();
  if (!name || !email || !message) return { ok: false, error: "Ad, e-posta ve mesaj zorunludur." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Geçerli bir e-posta girin." };
  if (message.length > 5000) return { ok: false, error: "Mesaj çok uzun (en fazla 5000 karakter)." };

  const s = await getPlatformSettings();
  const to = s.contactEmail;
  if (!to) return { ok: false, error: "İletişim adresi tanımlı değil — lütfen daha sonra tekrar deneyin." };
  try {
    await sendMail({
      to,
      subject: `[İletişim Formu] ${(input.subject ?? "").trim() || name}`,
      html: `
        <h2>Yeni iletişim formu mesajı</h2>
        <p><strong>Ad Soyad:</strong> ${esc(name)}</p>
        <p><strong>E-posta:</strong> ${esc(email)}</p>
        ${input.phone?.trim() ? `<p><strong>Telefon:</strong> ${esc(input.phone.trim())}</p>` : ""}
        ${input.subject?.trim() ? `<p><strong>Konu:</strong> ${esc(input.subject.trim())}</p>` : ""}
        <p><strong>Mesaj:</strong></p>
        <p style="white-space:pre-line">${esc(message)}</p>
      `,
    });
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    return { ok: false, error: msg === "SMTP_NOT_CONFIGURED" ? "E-posta altyapısı henüz yapılandırılmadı — lütfen doğrudan e-posta gönderin." : "Mesaj gönderilemedi, lütfen tekrar deneyin." };
  }
}
