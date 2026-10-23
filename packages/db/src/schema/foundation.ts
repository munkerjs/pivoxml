import {
  pgTable, uuid, text, timestamp, jsonb, boolean, integer, pgEnum, uniqueIndex, index,
} from "drizzle-orm/pg-core";

export const tenantStatus = pgEnum("tenant_status", ["onboarding", "active", "suspended"]);
export const memberRole = pgEnum("member_role", ["owner", "admin", "operator", "viewer", "supplier"]);
export const membershipStatus = pgEnum("membership_status", ["active", "invited", "disabled"]);
export const jobStatus = pgEnum("job_status", ["queued", "running", "succeeded", "failed"]);

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  status: tenantStatus("status").notNull().default("active"),
  settings: jsonb("settings").notNull().default({}),
  // Üyelik-bazlı ek özellik: Tedarikçi/Dükkân Portalı (pakete değil, müşteriye özel açılır).
  supplierPortalEnabled: boolean("supplier_portal_enabled").notNull().default(false),
  supplierShopLimit: integer("supplier_shop_limit"), // null = sınırsız
  // Müşteriye özel limit ez'leri (pakete EK/üstüne). Anahtar = LimitKey, değer = sayı (null = sınırsız).
  // Boş/tanımsız anahtar → paket limiti geçerli. Yalnız admin tarafından ayarlanır (per-tenant override).
  limitOverrides: jsonb("limit_overrides").$type<Record<string, number | null>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  slugUq: uniqueIndex("tenants_slug_uq").on(t.slug),
}));

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  name: text("name"),
  phone: text("phone"),
  passwordHash: text("password_hash"),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  emailUq: uniqueIndex("users_email_uq").on(t.email),
}));

export const memberships = pgTable("memberships", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: memberRole("role").notNull().default("viewer"),
  status: membershipStatus("status").notNull().default("active"),
  // supplier rolündeki kullanıcı bir dükkâna (suppliers.id) kilitlidir; diğer rollerde null.
  supplierId: uuid("supplier_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniqMember: uniqueIndex("memberships_tenant_user_uq").on(t.tenantId, t.userId),
  byUser: index("memberships_user_idx").on(t.userId),
}));

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: memberRole("role").notNull().default("viewer"),
  token: text("token").notNull(),
  invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tokenUq: uniqueIndex("invitations_token_uq").on(t.token),
  byTenant: index("invitations_tenant_idx").on(t.tenantId),
}));

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  meta: jsonb("meta").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("audit_logs_tenant_idx").on(t.tenantId),
}));

export const jobRuns = pgTable("job_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  status: jobStatus("status").notNull().default("queued"),
  stats: jsonb("stats").notNull().default({}),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("job_runs_tenant_idx").on(t.tenantId),
}));

export const consentDocType = pgEnum("consent_doc_type", [
  "kvkk",
  "privacy",
  "commercial_message",
  "membership_agreement",
]);

export const consents = pgTable("consents", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  documentType: consentDocType("document_type").notNull(),
  documentVersion: text("document_version").notNull(),
  accepted: boolean("accepted").notNull().default(false),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("consents_tenant_idx").on(t.tenantId),
  byUser: index("consents_user_idx").on(t.userId),
}));

export const platformSettings = pgTable("platform_settings", {
  id: uuid("id").primaryKey(),
  siteName: text("site_name").notNull().default("Velocity"),
  /** Görsel üretim modelleri için müşteriye gösterilen fiyat (model id → USD); yoksa gerçek maliyet. */
  imagePricing: jsonb("image_pricing").$type<Record<string, number>>().notNull().default({}),
  logoUrl: text("logo_url"),
  contactEmail: text("contact_email"),
  registrationOpen: boolean("registration_open").notNull().default(true),
  requireEmailVerification: boolean("require_email_verification").notNull().default(false),
  defaultLocale: text("default_locale").notNull().default("tr"),
  defaultCurrency: text("default_currency").notNull().default("TRY"),
  exchangeRateSource: text("exchange_rate_source").notNull().default("tcmb"),
  anthropicApiKeyEnc: text("anthropic_api_key_enc"),
  anthropicModel: text("anthropic_model").notNull().default("claude-sonnet-4-6"),
  openaiApiKeyEnc: text("openai_api_key_enc"),
  geminiApiKeyEnc: text("gemini_api_key_enc"),
  activeAiModelId: text("active_ai_model_id"),
  smtpHost: text("smtp_host"),
  smtpPort: integer("smtp_port"),
  smtpUser: text("smtp_user"),
  smtpPassEnc: text("smtp_pass_enc"),
  smtpFrom: text("smtp_from"),
  gaMeasurementId: text("ga_measurement_id"),
  recaptchaSiteKey: text("recaptcha_site_key"),
  recaptchaSecretKeyEnc: text("recaptcha_secret_key_enc"),
  googleClientId: text("google_client_id"),          // Google ile Giriş (OAuth)
  googleClientSecretEnc: text("google_client_secret_enc"),
  paymentProvider: text("payment_provider").notNull().default("none"),
  paymentPublicKey: text("payment_public_key"),
  paymentSecretKeyEnc: text("payment_secret_key_enc"),
  paymentSaltEnc: text("payment_salt_enc"), // PayTR merchant_salt (şifreli)
  paymentTestMode: boolean("payment_test_mode").notNull().default(true),
  gracePeriodDays: integer("grace_period_days").notNull().default(7), // dönem bitince panel kaç gün açık kalır
  themePrimary: text("theme_primary").notNull().default("#4f46e5"),
  themeSecondary: text("theme_secondary").notNull().default("#64748b"),
  // Panel v2 platform teması (apps/web/src/lib/themeV2.ts sanitizeThemeV2 ile okunur). Boş = varsayılan.
  themeV2: jsonb("theme_v2").$type<Record<string, unknown>>().notNull().default({}),
  whatsappNumber: text("whatsapp_number"),
  faviconUrl: text("favicon_url"),
  seoMetaTitle: text("seo_meta_title"),
  seoMetaDescription: text("seo_meta_description"),
  // Özel paket birim fiyatları (TL): { enabled, baseFeeTry, yearlyDiscountPct, dims: [{key,label,blockSize,priceTry,min,max,step,def}] }
  customPricing: jsonb("custom_pricing"),
  // Şirket bilgileri (KVKK/gizlilik metinlerinde "veri sorumlusu" bloğu): {legalName,address,taxOffice,taxNumber,mersisNo,phone,email,kepAddress}
  companyInfo: jsonb("company_info").$type<Record<string, string>>(),
  seoKeywords: text("seo_keywords"),
  ogTitle: text("og_title"),
  ogDescription: text("og_description"),
  ogImageUrl: text("og_image_url"),
  twitterSite: text("twitter_site"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
