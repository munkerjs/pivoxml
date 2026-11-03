import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, timestamp, index, uniqueIndex, jsonb } from "drizzle-orm/pg-core";
import { tenants, users } from "./foundation";

export const companyType = pgEnum("company_type", ["sahis", "kurumsal"]);
export const aiProvider = pgEnum("ai_provider", ["anthropic", "openai", "gemini"]);

export const suppliers = pgTable("suppliers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  legalTitle: text("legal_title"),
  ownerName: text("owner_name"),
  taxOffice: text("tax_office"),
  taxNumber: text("tax_number"),
  companyType: companyType("company_type").notNull().default("kurumsal"),
  website: text("website"),
  companyAddress: text("company_address"),
  city: text("city"),          // il (dükkân/tedarikçi adresi)
  district: text("district"),  // ilçe
  returnWarehouseAddress: text("return_warehouse_address"),
  about: text("about"),
  phone1: text("phone1"),
  phone2: text("phone2"),
  email: text("email"),
  orderEmail: text("order_email"),          // satın alma siparişi maillerinin gideceği özel adres
  techContactName: text("tech_contact_name"),
  techContactEmail: text("tech_contact_email"),
  techContactPhone: text("tech_contact_phone"),
  status: boolean("status").notNull().default(true),
  xmlIntegrationActive: boolean("xml_integration_active").notNull().default(true),
  priority: integer("priority").notNull().default(0),
  defaultProfitMargin: numeric("default_profit_margin", { precision: 6, scale: 2 }),
  avgDeliveryDays: integer("avg_delivery_days"),
  employeeCount: integer("employee_count"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdx: index("suppliers_tenant_idx").on(t.tenantId),
}));

export const devNotes = pgTable("dev_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  noteDate: timestamp("note_date", { withTimezone: true }).notNull().defaultNow(),
  title: text("title").notNull(),
  category: text("category").notNull().default("genel"),
  body: text("body").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  dateIdx: index("dev_notes_date_idx").on(t.noteDate),
}));

export const aiModels = pgTable("ai_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: aiProvider("provider").notNull(),
  modelId: text("model_id").notNull(),
  label: text("label").notNull(),
  inputCostPer1m: numeric("input_cost_per_1m", { precision: 12, scale: 4 }).notNull().default("0"),
  outputCostPer1m: numeric("output_cost_per_1m", { precision: 12, scale: 4 }).notNull().default("0"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  modelIdx: uniqueIndex("ai_models_model_idx").on(t.modelId),
}));

// Müşteri (tenant) kendi AI yapılandırması: katalogdan bir model seçer + kendi API anahtarını girer (kendi maliyeti).
export const tenantAiSettings = pgTable("tenant_ai_settings", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  activeAiModelId: uuid("active_ai_model_id"), // aiModels.id (global katalog); katalog silinirse yok sayılır.
  anthropicKeyEnc: text("anthropic_key_enc"),
  openaiKeyEnc: text("openai_key_enc"),
  geminiKeyEnc: text("gemini_key_enc"),
  // Blog görsel kaynakları (Faz C2) için API anahtarları — şifreli saklanır, istemciye dönmez.
  pexelsKeyEnc: text("pexels_key_enc"),
  unsplashKeyEnc: text("unsplash_key_enc"),
  // AI Görünürlük (Perplexity sonar) API anahtarı — şifreli, istemciye dönmez.
  perplexityKeyEnc: text("perplexity_key_enc"),
  // fal.ai (AI ürün görseli üretimi + arka plan silme) API anahtarı — şifreli, istemciye dönmez.
  falKeyEnc: text("fal_key_enc"),
  // Ideogram API anahtarı (ürün görseli üretimi / arka plan değiştirme) — şifreli, istemciye dönmez.
  ideogramKeyEnc: text("ideogram_key_enc"),
  // Ürün videosu (0191): ElevenLabs seslendirme + Pixabay stok video anahtarları — şifreli, istemciye dönmez.
  elevenlabsKeyEnc: text("elevenlabs_key_enc"),
  pixabayKeyEnc: text("pixabay_key_enc"),
  // Görsel Stüdyosu varsayılanları (ölçü/doluluk/hiza/format/kalite) — bkz. apps/web lib/imageStudio.
  imageStudio: jsonb("image_studio").$type<Record<string, unknown>>().notNull().default({}),
  // IndexNow anahtarı — GİZLİ DEĞİL (site kökünde <key>.txt olarak yayınlanır), şifresiz saklanır.
  indexnowKey: text("indexnow_key"),
  // Görev grubuna göre sıralı model yönlendirmesi (bkz. tenant-ai-connections.ts AiRouting).
  routing: jsonb("routing").$type<Record<string, { ref: string; model: string }[]>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Ek AI sağlayıcı bağlantıları (OpenAI uyumlu API): OpenRouter / Groq / Cerebras / xAI / DeepSeek / Mistral / OpenCode Zen / özel.
export const tenantAiConnections = pgTable("tenant_ai_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  preset: text("preset").notNull(),
  label: text("label").notNull(),
  baseUrl: text("base_url").notNull(),
  apiKeyEnc: text("api_key_enc"),
  models: jsonb("models").$type<{ id: string; label?: string; inputUsd?: number; outputUsd?: number }[]>().notNull().default([]),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("tenant_ai_connections_tenant_idx").on(t.tenantId) }));

export const aiUsageLogs = pgTable("ai_usage_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
  feature: text("feature"),                       // hangi işlem: blog/analiz/görünürlük/görsel/vb.
  status: text("status").notNull().default("ok"), // ok | error
  provider: text("provider").notNull(),
  modelId: text("model_id").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
  /** Müşteriye gösterilen/faturalanan tutar (görsel modellerde yönetim fiyatı); NULL = cost_usd. */
  billedUsd: numeric("billed_usd", { precision: 12, scale: 6 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  createdIdx: index("ai_usage_created_idx").on(t.createdAt),
  // Müşteri-bazlı maliyet + aylık kota sorguları (where tenant_id = X and created_at >= ...) taramasın (L40, 0127).
  tenantCreatedIdx: index("ai_usage_tenant_created_idx").on(t.tenantId, t.createdAt),
}));

// Aktif oturum izleme: her sayfa geçişinde upsert edilir (JWT oturumlarında sunucu-yanı kayıt yoktur).
export const userActivity = pgTable("user_activity", {
  userId: uuid("user_id").primaryKey(),
  email: text("email").notNull(),
  tenantId: uuid("tenant_id"),
  path: text("path").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
