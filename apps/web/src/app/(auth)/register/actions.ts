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
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  const kvkk = formData.get("kvkk") === "on";
  const membershipAgreement = formData.get("membershipAgreement") === "on";
  const commercialMessage = formData.get("commercialMessage") === "on";

  const settings = await getPlatformSettings();
  if (!settings.registrationOpen) return { ok: false, error: "Kayıt şu anda kapalı." };

  if (!fullName || !email || !password) return { ok: false, error: "Zorunlu alanları doldurun." };
  if (password.length < 6) return { ok: false, error: "Şifre en az 6 karakter olmalı." };
  if (password !== passwordConfirm) return { ok: false, error: "Şifreler eşleşmiyor." };
  if (!kvkk || !membershipAgreement)
    return { ok: false, error: "KVKK ve Üyelik Sözleşmesi onayı zorunludur." };

  const ip = (await headers()).get("x-forwarded-for") ?? undefined;
  try {
    await registerTenantOwner(getDb(), {
      fullName,
      email,
      phone: phone || undefined,
      password,
      consents: { kvkk, membershipAgreement, commercialMessage },
      ip,
    });
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === "EMAIL_TAKEN") return { ok: false, error: "Bu e-posta zaten kayıtlı." };
    return { ok: false, error: "Kayıt sırasında bir hata oluştu." };
  }
}
