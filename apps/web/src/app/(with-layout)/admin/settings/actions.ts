"use server";
import { updatePlatformSettings } from "@velocity/db";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { saveUploadedImage } from "@/lib/uploads";
import { sanitizeThemeV2 } from "@/lib/themeV2";

export async function saveSettings(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const str = (k: string) => String(formData.get(k) ?? "");
  // Renk değerleri <style> içine enjekte edildiği için sunucuda hex doğrula (breakout XSS engeli).
  const hex = (k: string, fallback: string) => {
    const v = str(k).trim();
    return /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
  };
  const logoFile = formData.get("logoFile");
  const faviconFile = formData.get("faviconFile");
  const ogImageFile = formData.get("ogImageFile");
  const logoUrl = logoFile instanceof File && logoFile.size > 0 ? await saveUploadedImage(logoFile, "logo") : undefined;
  const faviconUrl = faviconFile instanceof File && faviconFile.size > 0 ? await saveUploadedImage(faviconFile, "favicon") : undefined;
  const ogImageUrl = ogImageFile instanceof File && ogImageFile.size > 0 ? await saveUploadedImage(ogImageFile, "og") : undefined;
  await updatePlatformSettings({
    siteName: str("siteName") || "Velocity",
    companyInfo: {
      legalName: str("companyLegalName"), address: str("companyAddress"),
      taxOffice: str("companyTaxOffice"), taxNumber: str("companyTaxNumber"),
      mersisNo: str("companyMersisNo"), phone: str("companyPhone"),
      email: str("companyEmail"), kepAddress: str("companyKepAddress"),
    },
    logoUrl,
    faviconUrl,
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
    openaiApiKey: str("openaiApiKey"),
    geminiApiKey: str("geminiApiKey"),
    activeAiModelId: str("activeAiModelId") || null,
    smtpPass: str("smtpPass"),
    gaMeasurementId: str("gaMeasurementId") || null,
    recaptchaSiteKey: str("recaptchaSiteKey") || null,
    recaptchaSecretKey: str("recaptchaSecretKey"),
    googleClientId: str("googleClientId") || null,
    googleClientSecret: str("googleClientSecret"),
    paymentProvider: str("paymentProvider") || "none",
    paymentPublicKey: str("paymentPublicKey") || null,
    paymentSecretKey: str("paymentSecretKey"),
    paymentSalt: str("paymentSalt"),
    paymentTestMode: formData.get("paymentTestMode") === "on",
    gracePeriodDays: Math.max(0, parseInt(String(formData.get("gracePeriodDays") ?? "7"), 10) || 7),
    themePrimary: hex("themePrimary", "#4f46e5"),
    themeSecondary: hex("themeSecondary", "#64748b"),
    // Yeni tasarım teması: JSON → doğrulanmış nesne (renkler yalnız #rrggbb; <style>'a güvenle girer).
    ...(formData.has("themeV2") ? { themeV2: (() => { try { return { ...sanitizeThemeV2(JSON.parse(str("themeV2"))) }; } catch { return undefined; } })() } : {}),
    whatsappNumber: str("whatsappNumber") || null,
    seoMetaTitle: str("seoMetaTitle") || null,
    seoMetaDescription: str("seoMetaDescription") || null,
    seoKeywords: str("seoKeywords") || null,
    ogTitle: str("ogTitle") || null,
    ogDescription: str("ogDescription") || null,
    ogImageUrl,
    twitterSite: str("twitterSite") || null,
  });
  // Tema tüm sayfaların kök düzeninde basıldığı için kök düzeni tazele.
  revalidatePath("/", "layout");
}
