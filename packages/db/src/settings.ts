import { eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";

const SINGLETON_ID = "00000000-0000-0000-0000-000000000001";

export interface CompanyInfo {
  legalName?: string; address?: string; taxOffice?: string; taxNumber?: string;
  mersisNo?: string; phone?: string; email?: string; kepAddress?: string;
}

export interface PlatformSettingsView {
  siteName: string;
  companyInfo: CompanyInfo | null;
  logoUrl: string | null;
  contactEmail: string | null;
  registrationOpen: boolean;
  requireEmailVerification: boolean;
  defaultLocale: string;
  defaultCurrency: string;
  exchangeRateSource: string;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  smtpFrom: string | null;
  anthropicModel: string;
  gaMeasurementId: string | null;
  recaptchaSiteKey: string | null;
  paymentProvider: string;
  paymentPublicKey: string | null;
  themePrimary: string;
  themeSecondary: string;
  /** Ham v2 tema nesnesi (web tarafında sanitizeThemeV2 ile normalize edilir). */
  themeV2: Record<string, unknown>;
  imagePricing: Record<string, number>;
  whatsappNumber: string | null;
  faviconUrl: string | null;
  seoMetaTitle: string | null;
  seoMetaDescription: string | null;
  seoKeywords: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImageUrl: string | null;
  twitterSite: string | null;
  activeAiModelId: string | null;
  anthropicKeySet: boolean;
  openaiKeySet: boolean;
  geminiKeySet: boolean;
  smtpPassSet: boolean;
  recaptchaSecretSet: boolean;
  googleClientId: string | null;
  googleClientSecretSet: boolean;
  paymentSecretSet: boolean;
  paymentSaltSet: boolean;
  paymentTestMode: boolean;
  gracePeriodDays: number;
}

export interface PlatformSettingsPatch {
  siteName?: string;
  companyInfo?: CompanyInfo;
  logoUrl?: string | null;
  contactEmail?: string | null;
  registrationOpen?: boolean;
  requireEmailVerification?: boolean;
  defaultLocale?: string;
  defaultCurrency?: string;
  exchangeRateSource?: string;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpFrom?: string | null;
  anthropicModel?: string;
  gaMeasurementId?: string | null;
  recaptchaSiteKey?: string | null;
  paymentProvider?: string;
  paymentPublicKey?: string | null;
  themePrimary?: string;
  themeSecondary?: string;
  themeV2?: Record<string, unknown>;
  imagePricing?: Record<string, number>;
  whatsappNumber?: string | null;
  faviconUrl?: string | null;
  seoMetaTitle?: string | null;
  seoMetaDescription?: string | null;
  seoKeywords?: string | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImageUrl?: string | null;
  twitterSite?: string | null;
  activeAiModelId?: string | null;
  anthropicApiKey?: string; // plaintext; empty/undefined keeps existing
  openaiApiKey?: string;
  geminiApiKey?: string;
  smtpPass?: string;
  recaptchaSecretKey?: string;
  googleClientId?: string | null;
  googleClientSecret?: string;
  paymentSecretKey?: string;
  paymentSalt?: string; // PayTR merchant_salt; boş/undefined mevcutu korur
  paymentTestMode?: boolean;
  gracePeriodDays?: number;
}

export interface ActiveAiConfig {
  provider: "anthropic" | "openai" | "gemini" | "openai_compat"; modelId: string; apiKey: string; tenantId?: string | null; userId?: string | null;
  /** openai_compat: OpenAI uyumlu kök adres (…/v1). */
  baseUrl?: string;
  /** Yönlendirme adımı kaynağı ("builtin:<id>" ya da bağlantı id) + görünen ad + sağlayıcı (groq, openrouter…). */
  ref?: string; label?: string; vendor?: string;
  /** Model fiyatı (USD / 1M token). Tanımlıysa maliyet buradan hesaplanır (bağlantı modelleri katalogda olmadığı için). */
  inputUsd?: number; outputUsd?: number;
}
/** Sistemde tanımlı varsayılan (aktif) AI modeli + çözülmüş API anahtarı. Anahtar yoksa null. */
export async function getActiveAiConfig(db: Database = getDb()): Promise<ActiveAiConfig | null> {
  const r = await ensureRow(db);
  let provider: "anthropic" | "openai" | "gemini" = "anthropic";
  let modelId = r.anthropicModel;
  // activeAiModelId aiModels.id (uuid) olmalı; eski/hatalı veride model adı olabilir → geçersizse yok say.
  const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  if (r.activeAiModelId && isUuid(r.activeAiModelId)) {
    const m = await db.query.aiModels.findFirst({ where: eq(schema.aiModels.id, r.activeAiModelId) });
    if (m) { provider = m.provider as typeof provider; modelId = m.modelId; }
  }
  const enc = provider === "openai" ? r.openaiApiKeyEnc : provider === "gemini" ? r.geminiApiKeyEnc : r.anthropicApiKeyEnc;
  if (!enc) return null;
  return { provider, modelId, apiKey: decryptSecret(enc) };
}

async function ensureRow(db: Database) {
  const found = await db.query.platformSettings.findFirst({
    where: eq(schema.platformSettings.id, SINGLETON_ID),
  });
  if (found) return found;
  const [created] = await db
    .insert(schema.platformSettings)
    .values({ id: SINGLETON_ID })
    .returning();
  return created;
}

export async function getPlatformSettings(db: Database = getDb()): Promise<PlatformSettingsView> {
  const r = await ensureRow(db);
  return {
    siteName: r.siteName,
    companyInfo: (r.companyInfo as CompanyInfo | null) ?? null,
    logoUrl: r.logoUrl,
    contactEmail: r.contactEmail,
    registrationOpen: r.registrationOpen,
    requireEmailVerification: r.requireEmailVerification,
    defaultLocale: r.defaultLocale,
    defaultCurrency: r.defaultCurrency,
    exchangeRateSource: r.exchangeRateSource,
    smtpHost: r.smtpHost,
    smtpPort: r.smtpPort,
    smtpUser: r.smtpUser,
    smtpFrom: r.smtpFrom,
    anthropicModel: r.anthropicModel,
    gaMeasurementId: r.gaMeasurementId,
    recaptchaSiteKey: r.recaptchaSiteKey,
    paymentProvider: r.paymentProvider,
    paymentPublicKey: r.paymentPublicKey,
    themePrimary: r.themePrimary,
    themeSecondary: r.themeSecondary,
    themeV2: (r.themeV2 as Record<string, unknown> | null) ?? {},
    imagePricing: (r.imagePricing as Record<string, number> | null) ?? {},
    whatsappNumber: r.whatsappNumber,
    faviconUrl: r.faviconUrl,
    seoMetaTitle: r.seoMetaTitle,
    seoMetaDescription: r.seoMetaDescription,
    seoKeywords: r.seoKeywords,
    ogTitle: r.ogTitle,
    ogDescription: r.ogDescription,
    ogImageUrl: r.ogImageUrl,
    twitterSite: r.twitterSite,
    activeAiModelId: r.activeAiModelId,
    anthropicKeySet: !!r.anthropicApiKeyEnc,
    openaiKeySet: !!r.openaiApiKeyEnc,
    geminiKeySet: !!r.geminiApiKeyEnc,
    smtpPassSet: !!r.smtpPassEnc,
    recaptchaSecretSet: !!r.recaptchaSecretKeyEnc,
    googleClientId: r.googleClientId ?? null,
    googleClientSecretSet: !!r.googleClientSecretEnc,
    paymentSecretSet: !!r.paymentSecretKeyEnc,
    paymentSaltSet: !!r.paymentSaltEnc,
    paymentTestMode: r.paymentTestMode,
    gracePeriodDays: r.gracePeriodDays,
  };
}

/** Google ile Giriş konfigi (auth.ts lazy init'te okunur). Tanımlı değilse null. */
export async function getGoogleAuthConfig(db: Database = getDb()): Promise<{ clientId: string; clientSecret: string } | null> {
  const r = await db.query.platformSettings.findFirst();
  if (!r?.googleClientId || !r?.googleClientSecretEnc) return null;
  try { return { clientId: r.googleClientId, clientSecret: decryptSecret(r.googleClientSecretEnc) }; }
  catch { return null; }
}

export async function updatePlatformSettings(
  patch: PlatformSettingsPatch,
  db: Database = getDb(),
): Promise<void> {
  await ensureRow(db);
  const set: Record<string, unknown> = { updatedAt: new Date() };
  const plain: (keyof PlatformSettingsPatch)[] = [
    "siteName", "companyInfo", "logoUrl", "contactEmail", "registrationOpen", "requireEmailVerification",
    "defaultLocale", "defaultCurrency", "exchangeRateSource",
    "smtpHost", "smtpPort", "smtpUser", "smtpFrom",
    "anthropicModel", "gaMeasurementId", "recaptchaSiteKey", "googleClientId",
    "paymentProvider", "paymentPublicKey", "paymentTestMode", "gracePeriodDays", "themePrimary", "themeSecondary", "themeV2", "imagePricing", "whatsappNumber", "faviconUrl",
    "seoMetaTitle", "seoMetaDescription", "seoKeywords", "ogTitle", "ogDescription", "ogImageUrl", "twitterSite",
    "activeAiModelId",
  ];
  for (const f of plain) if (patch[f] !== undefined) set[f] = patch[f];
  if (patch.anthropicApiKey) set.anthropicApiKeyEnc = encryptSecret(patch.anthropicApiKey);
  if (patch.openaiApiKey) set.openaiApiKeyEnc = encryptSecret(patch.openaiApiKey);
  if (patch.geminiApiKey) set.geminiApiKeyEnc = encryptSecret(patch.geminiApiKey);
  if (patch.smtpPass) set.smtpPassEnc = encryptSecret(patch.smtpPass);
  if (patch.recaptchaSecretKey) set.recaptchaSecretKeyEnc = encryptSecret(patch.recaptchaSecretKey);
  if (patch.googleClientSecret) set.googleClientSecretEnc = encryptSecret(patch.googleClientSecret);
  if (patch.paymentSecretKey) set.paymentSecretKeyEnc = encryptSecret(patch.paymentSecretKey);
  if (patch.paymentSalt) set.paymentSaltEnc = encryptSecret(patch.paymentSalt);
  await db.update(schema.platformSettings).set(set).where(eq(schema.platformSettings.id, SINGLETON_ID));
}

export async function getDecryptedSecret(
  field: "anthropicApiKey" | "openaiApiKey" | "geminiApiKey" | "smtpPass" | "recaptchaSecret" | "paymentSecret" | "paymentSalt",
  db: Database = getDb(),
): Promise<string | null> {
  const r = await ensureRow(db);
  const enc =
    field === "anthropicApiKey" ? r.anthropicApiKeyEnc
    : field === "openaiApiKey" ? r.openaiApiKeyEnc
    : field === "geminiApiKey" ? r.geminiApiKeyEnc
    : field === "smtpPass" ? r.smtpPassEnc
    : field === "recaptchaSecret" ? r.recaptchaSecretKeyEnc
    : field === "paymentSalt" ? r.paymentSaltEnc
    : r.paymentSecretKeyEnc;
  return enc ? decryptSecret(enc) : null;
}
