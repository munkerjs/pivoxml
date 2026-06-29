"use server";
import { updatePlatformSettings } from "@velocity/db";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export async function saveSettings(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const str = (k: string) => String(formData.get(k) ?? "");
  await updatePlatformSettings({
    siteName: str("siteName") || "Velocity",
    logoUrl: str("logoUrl") || null,
    contactEmail: str("contactEmail") || null,
    registrationOpen: formData.get("registrationOpen") === "on",
    requireEmailVerification: formData.get("requireEmailVerification") === "on",
    defaultLocale: str("defaultLocale") || "tr",
    defaultCurrency: str("defaultCurrency") || "TRY",
    exchangeRateSource: str("exchangeRateSource") || "tcmb",
    smtpHost: str("smtpHost") || null,
    smtpPort: str("smtpPort") ? Number(str("smtpPort")) : null,
    smtpUser: str("smtpUser") || null,
    smtpFrom: str("smtpFrom") || null,
    anthropicApiKey: str("anthropicApiKey"),
    anthropicModel: str("anthropicModel") || "claude-sonnet-4-6",
    smtpPass: str("smtpPass"),
    gaMeasurementId: str("gaMeasurementId") || null,
    recaptchaSiteKey: str("recaptchaSiteKey") || null,
    recaptchaSecretKey: str("recaptchaSecretKey"),
    paymentProvider: str("paymentProvider") || "none",
    paymentPublicKey: str("paymentPublicKey") || null,
    paymentSecretKey: str("paymentSecretKey"),
    themePrimary: str("themePrimary") || "#4f46e5",
    themeSecondary: str("themeSecondary") || "#64748b",
    whatsappNumber: str("whatsappNumber") || null,
  });
  revalidatePath("/admin/settings");
}
