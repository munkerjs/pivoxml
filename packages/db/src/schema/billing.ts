import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, jsonb, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { ModuleKey, PackageLimits } from "../catalog";
import { tenants, users } from "./foundation";

export const packages = pgTable("packages", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  // Özel paket: fiyatlandırmadaki "Kendi Paketini Oluştur" ile satın alma anında üretilir; kataloglarda listelenmez.
  isCustom: boolean("is_custom").notNull().default(false),
  // Gizli paket: admin oluşturur/atar ama public fiyatlandırma + ödeme/onboarding + yükseltme adımlarında GÖRÜNMEZ.
  // (isCustom'dan farkı: tekrar kullanılabilir, admin tarafından seçili müşterilere atanır; ephemeral değil.)
  isHidden: boolean("is_hidden").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  priceMonthlyUsd: numeric("price_monthly_usd", { precision: 10, scale: 2 }).notNull().default("0"),
  priceYearlyUsd: numeric("price_yearly_usd", { precision: 10, scale: 2 }).notNull().default("0"),
  modules: jsonb("modules").$type<ModuleKey[]>().notNull().default([]),
  limits: jsonb("limits").$type<PackageLimits>().notNull().default({}),
  discountMonthlyPct: numeric("discount_monthly_pct", { precision: 5, scale: 2 }),
  discountYearlyPct: numeric("discount_yearly_pct", { precision: 5, scale: 2 }),
  discountStartsAt: timestamp("discount_starts_at", { withTimezone: true }),
  discountEndsAt: timestamp("discount_ends_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  slugIdx: uniqueIndex("packages_slug_idx").on(t.slug),
}));

export const billingCycle = pgEnum("billing_cycle", ["monthly", "yearly"]);
export const subscriptionStatus = pgEnum("subscription_status", ["pending_payment", "active", "past_due", "canceled", "expired"]);
export const paymentProviderEnum = pgEnum("payment_provider_kind", ["sandbox", "iyzico", "paytr"]);
export const orderStatus = pgEnum("order_status", ["initiated", "pending", "success", "failed", "refunded"]);

export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  packageId: uuid("package_id").notNull().references(() => packages.id),
  billingCycle: billingCycle("billing_cycle").notNull(),
  status: subscriptionStatus("status").notNull().default("pending_payment"),
  priceUsd: numeric("price_usd", { precision: 10, scale: 2 }).notNull(),
  priceTryLocked: numeric("price_try_locked", { precision: 12, scale: 2 }).notNull(),
  fxRate: numeric("fx_rate", { precision: 12, scale: 6 }).notNull(),
  fxSource: text("fx_source").notNull(),
  currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  canceledAt: timestamp("canceled_at", { withTimezone: true }),
  // Worker mail cron'u: aynı dönem için hatırlatma/süre-doldu maili bir kez gönderilsin.
  reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
  expiredNoticeSentAt: timestamp("expired_notice_sent_at", { withTimezone: true }),
});

export const paymentOrders = pgTable("payment_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  subscriptionId: uuid("subscription_id").references(() => subscriptions.id),
  provider: paymentProviderEnum("provider").notNull(),
  amountUsd: numeric("amount_usd", { precision: 10, scale: 2 }).notNull(),
  amountTry: numeric("amount_try", { precision: 12, scale: 2 }).notNull(),
  fxRate: numeric("fx_rate", { precision: 12, scale: 6 }).notNull(),
  status: orderStatus("status").notNull().default("initiated"),
  providerRef: text("provider_ref"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  raw: jsonb("raw"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const companyProfiles = pgTable("company_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  legalName: text("legal_name").notNull(),
  taxOffice: text("tax_office").notNull(),
  taxNumber: text("tax_number").notNull(),
  website: text("website"),
  billingAddress: text("billing_address").notNull(),
  city: text("city").notNull(),
  district: text("district"),
  postalCode: text("postal_code"),
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantUq: uniqueIndex("company_profiles_tenant_uq").on(t.tenantId),
}));
