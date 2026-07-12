"use server";
import { headers } from "next/headers";
import { getDb, getPlatformSettings } from "@velocity/db";
import { registerTenantOwner } from "@velocity/auth";

export interface RegisterResult {
  ok: boolean;
  error?: string;
}

export async function registerAction(formData: FormData): Promise<RegisterResult> {
  const fullName = String(formData.get("fullName") ?? "").trim();
  const companyName = String(formData.get("companyName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  const kvkk = formData.get("kvkk") === "on";
  const privacy = formData.get("privacy") === "on";
  const commercialMessage = formData.get("commercialMessage") === "on";

  const settings = await getPlatformSettings();
  if (!settings.registrationOpen) return { ok: false, error: "Kayıt şu anda kapalı." };

  if (!fullName || !companyName || !email || !password) return { ok: false, error: "Zorunlu alanları doldurun." };
  if (password.length < 8) return { ok: false, error: "Şifre en az 8 karakter olmalı." };
  if (password !== passwordConfirm) return { ok: false, error: "Şifreler eşleşmiyor." };
  if (!kvkk || !privacy)
    return { ok: false, error: "KVKK ve Gizlilik onayı zorunludur." };

  const ip = (await headers()).get("x-forwarded-for") ?? undefined;
  try {
    await registerTenantOwner(getDb(), {
      fullName,
      companyName,
      email,
      phone: phone || undefined,
      password,
      consents: { kvkk, privacy, commercialMessage },
      ip,
    });
    // Hoş geldin maili — best-effort (SMTP yoksa/kapalıysa kayıt yine başarılıdır).
    const { sendTemplateMail } = await import("@/lib/mail-send");
    const base = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "";
    void sendTemplateMail("welcome", email, { ad: fullName, sirket: companyName, panelLink: `${base}/dashboard` });
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === "EMAIL_TAKEN") return { ok: false, error: "Bu e-posta zaten kayıtlı." };
    return { ok: false, error: "Kayıt sırasında bir hata oluştu." };
  }
}
