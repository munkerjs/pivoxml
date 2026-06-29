# Onboarding Akışı + Ödeme/Provizyon (Dilim 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Müşteri sade kayıt olur → paket seçer → TRY özetini görür → (sandbox) ödeme yapar → fatura/şirket bilgilerini girer → hesabı aktifleşir; admin tüm ödeme denemelerini Provizyonlar'da izler.

**Architecture:** `@velocity/db`'ye `subscriptions`, `payment_orders`, `company_profiles` tabloları + modülleri (RLS yok, uygulama katmanında korunur). `tenant_status` enum'a `onboarding` eklenir. `registerTenantOwner` sadeleşir (şirket adı, onboarding durumu). apps/web'de `src/lib/payments/` ödeme soyutlaması (sandbox çalışır; iyzico/paytr iskelet). `(onboarding)` route grubu 4 adım + guard. Admin `Provizyonlar` DataGrid.

**Tech Stack:** Drizzle/Postgres, Testcontainers+Vitest, Auth.js, Next 16 server actions, shadcn/ui, TanStack DataGrid, TCMB fx (mevcut).

Spec: `docs/superpowers/specs/2026-06-29-membership-packages-and-theme-design.md` §8 (Onboarding) + §9 (Ödeme/Provizyon).

---

## Dosya yapısı

**Oluşturulacak:**
- `packages/db/src/subscriptions.ts` — subscription oluştur/aktifleştir/sorgula + onboarding durumu
- `packages/db/src/orders.ts` — payment_order oluştur/güncelle + admin listeleme
- `packages/db/src/company.ts` — company_profile upsert/get
- `packages/db/test/onboarding.test.ts` — subscription/order/company testleri
- `apps/web/src/lib/payments/types.ts` — `PaymentProvider` arayüzü
- `apps/web/src/lib/payments/sandbox.ts` — çalışan sandbox sağlayıcı
- `apps/web/src/lib/payments/iyzico.ts` — iskelet
- `apps/web/src/lib/payments/paytr.ts` — iskelet
- `apps/web/src/lib/payments/index.ts` — `getProvider()`
- `apps/web/src/lib/onboarding.ts` — onboarding adım çözümleyici (server)
- `apps/web/src/app/(onboarding)/layout.tsx` — guard + sade kabuk
- `apps/web/src/app/(onboarding)/onboarding/packages/page.tsx`
- `apps/web/src/app/(onboarding)/onboarding/summary/page.tsx`
- `apps/web/src/app/(onboarding)/onboarding/payment/page.tsx`
- `apps/web/src/app/(onboarding)/onboarding/company/page.tsx`
- `apps/web/src/app/(onboarding)/onboarding/actions.ts` — seç/öde/şirket kaydet
- `apps/web/src/app/(with-layout)/admin/provisions/page.tsx` — Provizyonlar listesi
- `apps/web/src/app/(with-layout)/admin/provisions/actions.ts`
- `apps/web/src/app/(with-layout)/admin/provisions/ProvisionsGrid.tsx`

**Değiştirilecek:**
- `packages/db/src/schema/foundation.ts` — `tenantStatus` enum += `onboarding`
- `packages/db/src/schema/billing.ts` — subscriptions, payment_orders, company_profiles
- `packages/db/src/index.ts` — yeni modül export'ları
- `packages/auth/src/register.ts` — `companyName`, onboarding durumu, privacy consent, membership zorunluluğu kalkar
- `packages/auth/test/*` — register testleri güncellenir
- `apps/web/src/app/(auth)/register/actions.ts` — sade alanlar + companyName
- `apps/web/src/components/auth/RegisterForm.tsx` — sade form (Şirket Adı, 3 checkbox)
- `apps/web/src/components/layout/nav-data.ts` — adminNav += Provizyonlar

---

## Part A — Veri katmanı

### Task 1: Şema — onboarding durumu + 3 tablo + migration

**Files:**
- Modify: `packages/db/src/schema/foundation.ts:5`
- Modify: `packages/db/src/schema/billing.ts`

- [ ] **Step 1: tenantStatus enum'a onboarding ekle**

`foundation.ts` satır 5:
```ts
export const tenantStatus = pgEnum("tenant_status", ["onboarding", "active", "suspended"]);
```

- [ ] **Step 2: billing.ts'e enum'lar + 3 tablo ekle**

`packages/db/src/schema/billing.ts` sonuna ekle (mevcut `packages` tablosunun altına), üstteki import'a `pgEnum` ve `references` için `tenants` ekle:
```ts
import { pgEnum } from "drizzle-orm/pg-core";
import { tenants, users } from "./foundation";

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
```

> Not: `billing.ts` zaten `pgTable, uuid, text, boolean, integer, numeric, jsonb, timestamp, uniqueIndex` import ediyor; sadece `pgEnum` ve `./foundation`'dan `tenants, users` eklenir.

- [ ] **Step 3: Migration üret ve uygula**

```bash
pnpm --filter @velocity/db generate
DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate
```
Expected: yeni migration; "migrations applied".

- [ ] **Step 4: Commit**

```bash
git add packages/db/src/schema packages/db/migrations
git commit -m "feat(db): onboarding tenant status + subscriptions/orders/company schema"
```

---

### Task 2: subscriptions + orders + company modülleri

**Files:**
- Create: `packages/db/src/subscriptions.ts`
- Create: `packages/db/src/orders.ts`
- Create: `packages/db/src/company.ts`
- Modify: `packages/db/src/index.ts`
- Test: `packages/db/test/onboarding.test.ts`

- [ ] **Step 1: Başarısız testi yaz**

`packages/db/test/onboarding.test.ts`:
```ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let userId = "";
let packageId = "";

beforeAll(async () => {
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-onb", status: "onboarding" }).returning();
  const [u] = await h.db.insert(schema.users).values({ email: "onb@acme.com", name: "Onb" }).returning();
  await h.db.insert(schema.memberships).values({ tenantId: t.id, userId: u.id, role: "owner" });
  const { createPackage } = await import("../src/packages");
  const p = await createPackage({ name: "Pro", slug: "pro-onb", priceMonthlyUsd: "49.00", priceYearlyUsd: "490.00" }, h.db);
  tenantId = t.id; userId = u.id; packageId = p.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("subscription lifecycle: pending -> active", async () => {
  const { createPendingSubscription, activateSubscription, getActiveSubscription } = await import("../src/subscriptions");
  const sub = await createPendingSubscription({
    tenantId, packageId, billingCycle: "monthly",
    priceUsd: "49.00", priceTryLocked: "1600.00", fxRate: "32.65", fxSource: "tcmb",
  }, h.db);
  expect(sub.status).toBe("pending_payment");
  expect(await getActiveSubscription(tenantId, h.db)).toBeUndefined();

  await activateSubscription(sub.id, h.db);
  const active = await getActiveSubscription(tenantId, h.db);
  expect(active?.id).toBe(sub.id);
  expect(active?.status).toBe("active");
  expect(active?.currentPeriodEnd).toBeTruthy();
});

test("order create + status update + paged list", async () => {
  const { createOrder, updateOrderStatus, listOrdersPage } = await import("../src/orders");
  const o = await createOrder({
    tenantId, userId, provider: "sandbox",
    amountUsd: "49.00", amountTry: "1600.00", fxRate: "32.65",
  }, h.db);
  expect(o.status).toBe("initiated");
  await updateOrderStatus(o.id, { status: "failed", errorCode: "DECLINED", errorMessage: "Kart reddedildi" }, h.db);
  const page = await listOrdersPage({ pageIndex: 0, pageSize: 10 }, h.db);
  expect(page.total).toBeGreaterThanOrEqual(1);
  expect(page.rows[0].errorCode).toBe("DECLINED");
});

test("company profile upsert by tenant", async () => {
  const { upsertCompanyProfile, getCompanyProfile } = await import("../src/company");
  await upsertCompanyProfile({
    tenantId, legalName: "Acme A.Ş.", taxOffice: "Kadıköy", taxNumber: "1234567890",
    billingAddress: "Adres 1", city: "İstanbul", phone: "02161234567", email: "fatura@acme.com",
  }, h.db);
  let c = await getCompanyProfile(tenantId, h.db);
  expect(c?.legalName).toBe("Acme A.Ş.");
  await upsertCompanyProfile({
    tenantId, legalName: "Acme Ltd.", taxOffice: "Kadıköy", taxNumber: "1234567890",
    billingAddress: "Adres 2", city: "İstanbul", phone: "02161234567", email: "fatura@acme.com",
  }, h.db);
  c = await getCompanyProfile(tenantId, h.db);
  expect(c?.legalName).toBe("Acme Ltd.");
  expect(c?.billingAddress).toBe("Adres 2");
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/db test -- onboarding`
Expected: FAIL — modüller yok.

- [ ] **Step 3: subscriptions.ts yaz**

`packages/db/src/subscriptions.ts`:
```ts
import { and, desc, eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface SubscriptionRow {
  id: string; tenantId: string; packageId: string;
  billingCycle: "monthly" | "yearly";
  status: "pending_payment" | "active" | "past_due" | "canceled" | "expired";
  priceUsd: string; priceTryLocked: string; fxRate: string; fxSource: string;
  currentPeriodStart: Date | null; currentPeriodEnd: Date | null;
  createdAt: Date; updatedAt: Date; canceledAt: Date | null;
}

export interface CreateSubscriptionInput {
  tenantId: string; packageId: string;
  billingCycle: "monthly" | "yearly";
  priceUsd: string; priceTryLocked: string; fxRate: string; fxSource: string;
}

export async function createPendingSubscription(input: CreateSubscriptionInput, db: Database = getDb()): Promise<SubscriptionRow> {
  const [row] = await db.insert(schema.subscriptions).values({
    tenantId: input.tenantId, packageId: input.packageId, billingCycle: input.billingCycle,
    status: "pending_payment", priceUsd: input.priceUsd, priceTryLocked: input.priceTryLocked,
    fxRate: input.fxRate, fxSource: input.fxSource,
  }).returning();
  return row as SubscriptionRow;
}

export async function activateSubscription(id: string, db: Database = getDb()): Promise<void> {
  const now = new Date();
  const sub = await db.query.subscriptions.findFirst({ where: eq(schema.subscriptions.id, id) });
  const end = new Date(now);
  if (sub?.billingCycle === "yearly") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);
  await db.update(schema.subscriptions).set({
    status: "active", currentPeriodStart: now, currentPeriodEnd: end, updatedAt: now,
  }).where(eq(schema.subscriptions.id, id));
}

export async function getActiveSubscription(tenantId: string, db: Database = getDb()): Promise<SubscriptionRow | undefined> {
  const row = await db.query.subscriptions.findFirst({
    where: and(eq(schema.subscriptions.tenantId, tenantId), eq(schema.subscriptions.status, "active")),
    orderBy: desc(schema.subscriptions.createdAt),
  });
  return row as SubscriptionRow | undefined;
}

export async function getLatestSubscription(tenantId: string, db: Database = getDb()): Promise<SubscriptionRow | undefined> {
  const row = await db.query.subscriptions.findFirst({
    where: eq(schema.subscriptions.tenantId, tenantId),
    orderBy: desc(schema.subscriptions.createdAt),
  });
  return row as SubscriptionRow | undefined;
}
```

- [ ] **Step 4: orders.ts yaz**

`packages/db/src/orders.ts`:
```ts
import { count, desc, eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface OrderRow {
  id: string; tenantId: string; userId: string; subscriptionId: string | null;
  provider: "sandbox" | "iyzico" | "paytr";
  amountUsd: string; amountTry: string; fxRate: string;
  status: "initiated" | "pending" | "success" | "failed" | "refunded";
  providerRef: string | null; errorCode: string | null; errorMessage: string | null;
  raw: unknown; createdAt: Date; updatedAt: Date;
}

export interface CreateOrderInput {
  tenantId: string; userId: string; subscriptionId?: string | null;
  provider: "sandbox" | "iyzico" | "paytr";
  amountUsd: string; amountTry: string; fxRate: string;
}

export async function createOrder(input: CreateOrderInput, db: Database = getDb()): Promise<OrderRow> {
  const [row] = await db.insert(schema.paymentOrders).values({
    tenantId: input.tenantId, userId: input.userId, subscriptionId: input.subscriptionId ?? null,
    provider: input.provider, amountUsd: input.amountUsd, amountTry: input.amountTry, fxRate: input.fxRate,
    status: "initiated",
  }).returning();
  return row as OrderRow;
}

export async function updateOrderStatus(id: string, patch: {
  status: OrderRow["status"]; providerRef?: string; errorCode?: string; errorMessage?: string; raw?: unknown;
}, db: Database = getDb()): Promise<void> {
  await db.update(schema.paymentOrders).set({
    status: patch.status,
    providerRef: patch.providerRef ?? null,
    errorCode: patch.errorCode ?? null,
    errorMessage: patch.errorMessage ?? null,
    raw: patch.raw ?? null,
    updatedAt: new Date(),
  }).where(eq(schema.paymentOrders.id, id));
}

export interface OrdersPageQuery { pageIndex: number; pageSize: number; sort?: { id: string; desc: boolean }; search?: string }

export async function listOrdersPage(q: OrdersPageQuery, db: Database = getDb()): Promise<{ rows: OrderRow[]; total: number }> {
  const [{ value: total }] = await db.select({ value: count() }).from(schema.paymentOrders);
  const rows = await db.select().from(schema.paymentOrders)
    .orderBy(desc(schema.paymentOrders.createdAt))
    .limit(q.pageSize).offset(q.pageIndex * q.pageSize);
  return { rows: rows as OrderRow[], total };
}
```

- [ ] **Step 5: company.ts yaz**

`packages/db/src/company.ts`:
```ts
import { eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";

export interface CompanyProfileRow {
  id: string; tenantId: string; legalName: string; taxOffice: string; taxNumber: string;
  website: string | null; billingAddress: string; city: string; district: string | null;
  postalCode: string | null; phone: string; email: string; createdAt: Date; updatedAt: Date;
}

export interface CompanyProfileInput {
  tenantId: string; legalName: string; taxOffice: string; taxNumber: string;
  website?: string | null; billingAddress: string; city: string; district?: string | null;
  postalCode?: string | null; phone: string; email: string;
}

export async function upsertCompanyProfile(input: CompanyProfileInput, db: Database = getDb()): Promise<void> {
  const now = new Date();
  await db.insert(schema.companyProfiles).values({
    tenantId: input.tenantId, legalName: input.legalName, taxOffice: input.taxOffice, taxNumber: input.taxNumber,
    website: input.website ?? null, billingAddress: input.billingAddress, city: input.city,
    district: input.district ?? null, postalCode: input.postalCode ?? null, phone: input.phone, email: input.email,
    updatedAt: now,
  }).onConflictDoUpdate({
    target: schema.companyProfiles.tenantId,
    set: {
      legalName: input.legalName, taxOffice: input.taxOffice, taxNumber: input.taxNumber,
      website: input.website ?? null, billingAddress: input.billingAddress, city: input.city,
      district: input.district ?? null, postalCode: input.postalCode ?? null, phone: input.phone, email: input.email,
      updatedAt: now,
    },
  });
}

export async function getCompanyProfile(tenantId: string, db: Database = getDb()): Promise<CompanyProfileRow | undefined> {
  const row = await db.query.companyProfiles.findFirst({ where: eq(schema.companyProfiles.tenantId, tenantId) });
  return row as CompanyProfileRow | undefined;
}
```

- [ ] **Step 6: index.ts'ten export et**

```ts
export { createPendingSubscription, activateSubscription, getActiveSubscription, getLatestSubscription } from "./subscriptions";
export type { SubscriptionRow, CreateSubscriptionInput } from "./subscriptions";
export { createOrder, updateOrderStatus, listOrdersPage } from "./orders";
export type { OrderRow, CreateOrderInput, OrdersPageQuery } from "./orders";
export { upsertCompanyProfile, getCompanyProfile } from "./company";
export type { CompanyProfileRow, CompanyProfileInput } from "./company";
```

- [ ] **Step 7: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/db test -- onboarding`
Expected: PASS (3 test).

- [ ] **Step 8: Commit**

```bash
git add packages/db/src/subscriptions.ts packages/db/src/orders.ts packages/db/src/company.ts packages/db/src/index.ts packages/db/test/onboarding.test.ts
git commit -m "feat(db): subscriptions, orders, company profile modules"
```

---

### Task 3: registerTenantOwner sadeleştirme (companyName + onboarding)

**Files:**
- Modify: `packages/auth/src/register.ts`
- Test: `packages/auth/test/register.test.ts` (mevcut testi güncelle)

- [ ] **Step 1: register.ts'i güncelle**

`RegisterInput`'a `companyName` ekle, consents'ten `membershipAgreement`'ı çıkar, `privacy` ekle:
```ts
export interface RegisterInput {
  fullName: string;
  companyName: string;
  email: string;
  phone?: string;
  password: string;
  consents: { kvkk: boolean; privacy: boolean; commercialMessage: boolean };
  ip?: string;
}
```
Guard'ı değiştir:
```ts
  if (!input.consents.kvkk || !input.consents.privacy) {
    throw new Error("REQUIRED_CONSENT_MISSING");
  }
```
Tenant adını/slug'ını şirket adından üret + onboarding durumu:
```ts
  const baseSlug = slugify(input.companyName);
```
Transaction içinde tenant insert:
```ts
    const [tenant] = await tx
      .insert(schema.tenants)
      .values({ name: input.companyName, slug, status: "onboarding" })
      .returning();
```
Consents insert'i güncelle (membership_agreement yerine privacy):
```ts
    await tx.insert(schema.consents).values([
      { tenantId: tenant.id, userId: user.id, documentType: "kvkk", documentVersion: DOC_VERSION, accepted: true, ip: input.ip ?? null },
      { tenantId: tenant.id, userId: user.id, documentType: "privacy", documentVersion: DOC_VERSION, accepted: true, ip: input.ip ?? null },
      { tenantId: tenant.id, userId: user.id, documentType: "commercial_message", documentVersion: DOC_VERSION, accepted: input.consents.commercialMessage, ip: input.ip ?? null },
    ]);
```

- [ ] **Step 2: Mevcut register testini güncelle ve çalıştır**

`packages/auth/test/register.test.ts` içinde `registerTenantOwner` çağrılarına `companyName` ekle ve `consents`'i `{ kvkk, privacy, commercialMessage }` yap. Eksik-consent testini `privacy: false` ile dene.

Run: `pnpm --filter @velocity/auth test`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add packages/auth
git commit -m "feat(auth): register takes companyName, onboarding status, privacy consent"
```

---

## Part B — Ödeme soyutlaması

### Task 4: PaymentProvider arayüzü + sandbox + iskeletler

**Files:**
- Create: `apps/web/src/lib/payments/types.ts`, `sandbox.ts`, `iyzico.ts`, `paytr.ts`, `index.ts`

- [ ] **Step 1: types.ts**

```ts
export interface CheckoutRequest {
  orderId: string;
  amountTry: string;
  description: string;
  simulateOutcome?: "success" | "failure"; // sandbox için
}
export interface CheckoutResult {
  mode: "inline" | "redirect";
  redirectUrl?: string;
}
export interface VerifyResult {
  status: "success" | "failed";
  providerRef?: string;
  errorCode?: string;
  errorMessage?: string;
}
export interface PaymentProvider {
  readonly kind: "sandbox" | "iyzico" | "paytr";
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  verify(payload: Record<string, string>): Promise<VerifyResult>;
}
```

- [ ] **Step 2: sandbox.ts**

```ts
import type { PaymentProvider, CheckoutRequest, CheckoutResult, VerifyResult } from "./types";

/** Geliştirme sağlayıcısı: ödeme sayfası kendi UI'ımızda; sonuç payload'tan okunur. */
export const sandboxProvider: PaymentProvider = {
  kind: "sandbox",
  async createCheckout(_req: CheckoutRequest): Promise<CheckoutResult> {
    return { mode: "inline" };
  },
  async verify(payload: Record<string, string>): Promise<VerifyResult> {
    if (payload.outcome === "success") {
      return { status: "success", providerRef: `SBX-${Date.now()}` };
    }
    return { status: "failed", errorCode: "SANDBOX_DECLINED", errorMessage: "Sandbox: ödeme reddedildi" };
  },
};
```

- [ ] **Step 3: iyzico.ts + paytr.ts iskeletleri**

`iyzico.ts`:
```ts
import type { PaymentProvider } from "./types";

// TODO: gerçek iyzico entegrasyonu (createCheckoutFormInitialize + retrieve).
export const iyzicoProvider: PaymentProvider = {
  kind: "iyzico",
  async createCheckout() { throw new Error("IYZICO_NOT_CONFIGURED"); },
  async verify() { throw new Error("IYZICO_NOT_CONFIGURED"); },
};
```
`paytr.ts`:
```ts
import type { PaymentProvider } from "./types";

// TODO: gerçek PayTR entegrasyonu (get-token + callback hash doğrulama).
export const paytrProvider: PaymentProvider = {
  kind: "paytr",
  async createCheckout() { throw new Error("PAYTR_NOT_CONFIGURED"); },
  async verify() { throw new Error("PAYTR_NOT_CONFIGURED"); },
};
```

- [ ] **Step 4: index.ts — getProvider**

```ts
import { getPlatformSettings } from "@velocity/db";
import type { PaymentProvider } from "./types";
import { sandboxProvider } from "./sandbox";
import { iyzicoProvider } from "./iyzico";
import { paytrProvider } from "./paytr";

export type { PaymentProvider, CheckoutRequest, CheckoutResult, VerifyResult } from "./types";

/** platform_settings.paymentProvider'a göre sağlayıcı seçer; bilinmiyorsa sandbox. */
export async function getProvider(): Promise<PaymentProvider> {
  const s = await getPlatformSettings();
  switch (s.paymentProvider) {
    case "iyzico": return iyzicoProvider;
    case "paytr": return paytrProvider;
    default: return sandboxProvider;
  }
}
```

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/payments
git commit -m "feat(web): payment provider abstraction (sandbox + iyzico/paytr stubs)"
```

---

## Part C — Onboarding akışı

### Task 5: onboarding durum çözümleyici + register sadeleştirme (UI)

**Files:**
- Create: `apps/web/src/lib/onboarding.ts`
- Modify: `apps/web/src/app/(auth)/register/actions.ts`
- Modify: `apps/web/src/components/auth/RegisterForm.tsx`

- [ ] **Step 1: onboarding.ts — adım çözümleyici**

```ts
import { auth } from "@/auth";
import { getActiveSubscription, getLatestSubscription, getCompanyProfile } from "@velocity/db";

export type OnboardingStep = "packages" | "summary" | "payment" | "company" | "done";

interface Membership { tenantId: string; tenantSlug: string; role: string }

/** Aktif kullanıcının onboarding adımını döndürür. */
export async function resolveOnboarding(): Promise<{ tenantId: string | null; step: OnboardingStep }> {
  const session = await auth();
  const memberships = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  const tenantId = memberships[0]?.tenantId ?? null;
  if (!tenantId) return { tenantId: null, step: "packages" };

  const active = await getActiveSubscription(tenantId);
  if (active) {
    const company = await getCompanyProfile(tenantId);
    return { tenantId, step: company ? "done" : "company" };
  }
  const latest = await getLatestSubscription(tenantId);
  if (latest && latest.status === "pending_payment") return { tenantId, step: "payment" };
  return { tenantId, step: "packages" };
}
```

- [ ] **Step 2: register/actions.ts — companyName + privacy**

`registerAction` içinde alanları güncelle:
```ts
  const fullName = String(formData.get("fullName") ?? "").trim();
  const companyName = String(formData.get("companyName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  const kvkk = formData.get("kvkk") === "on";
  const privacy = formData.get("privacy") === "on";
  const commercialMessage = formData.get("commercialMessage") === "on";
```
Doğrulama:
```ts
  if (!fullName || !companyName || !email || !password) return { ok: false, error: "Zorunlu alanları doldurun." };
  if (password.length < 6) return { ok: false, error: "Şifre en az 6 karakter olmalı." };
  if (password !== passwordConfirm) return { ok: false, error: "Şifreler eşleşmiyor." };
  if (!kvkk || !privacy) return { ok: false, error: "KVKK ve Gizlilik onayı zorunludur." };
```
`registerTenantOwner` çağrısı:
```ts
    await registerTenantOwner(getDb(), {
      fullName, companyName, email, phone: phone || undefined, password,
      consents: { kvkk, privacy, commercialMessage }, ip,
    });
```

- [ ] **Step 3: RegisterForm.tsx — sade alanlar**

Mevcut formda: Telefon zaten var. `companyName` alanı ekle (Ad Soyad'ın yanına), ve consent'lerden Üyelik Sözleşmesi'ni kaldır; Gizlilik checkbox'ı ekle. Yeni consent bloğu:
```tsx
        <div className="space-y-2 pt-1">
          <Consent name="kvkk"><Link href="/kvkk" target="_blank" className="text-foreground hover:underline">KVKK Aydınlatma Metni</Link>&apos;ni okudum, onaylıyorum.</Consent>
          <Consent name="privacy"><Link href="/gizlilik" target="_blank" className="text-foreground hover:underline">Gizlilik Politikası</Link>&apos;nı kabul ediyorum.</Consent>
          <Consent name="commercialMessage">Kampanyalar için SMS/E-posta ile iletişimi kabul ediyorum. (isteğe bağlı)</Consent>
        </div>
```
Ad Soyad + Şirket Adı satırı:
```tsx
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="fullName">Ad Soyad</Label><Input id="fullName" name="fullName" required /></div>
          <div className="space-y-1.5"><Label htmlFor="companyName">Şirket Adı</Label><Input id="companyName" name="companyName" required /></div>
        </div>
```
Başarılı kayıt sonrası yönlendirme `/dashboard` yerine `/onboarding/packages`:
```tsx
    router.push("/onboarding/packages");
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/lib/onboarding.ts "apps/web/src/app/(auth)/register" apps/web/src/components/auth/RegisterForm.tsx
git commit -m "feat(web): simplified registration (company + consents) -> onboarding"
```

---

### Task 6: Onboarding route grubu + guard + paket seçimi

**Files:**
- Create: `apps/web/src/app/(onboarding)/layout.tsx`
- Create: `apps/web/src/app/(onboarding)/onboarding/packages/page.tsx`
- Create: `apps/web/src/app/(onboarding)/onboarding/actions.ts`

- [ ] **Step 1: Guard + kabuk layout**

`apps/web/src/app/(onboarding)/layout.tsx`:
```tsx
import { redirect } from "next/navigation";
import Link from "next/link";
import { Zap } from "lucide-react";
import { auth } from "@/auth";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="flex h-14 items-center justify-between border-b bg-background px-4">
        <Link href="/" className="flex items-center gap-2 font-bold">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground"><Zap className="size-4" /></span>
          Velocity
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto max-w-4xl px-4 py-10">{children}</main>
    </div>
  );
}
```

- [ ] **Step 2: Seç action'ı**

`apps/web/src/app/(onboarding)/onboarding/actions.ts`:
```ts
"use server";
import { redirect } from "next/navigation";

export async function choosePackage(formData: FormData): Promise<void> {
  const packageId = String(formData.get("packageId") ?? "");
  const cycle = String(formData.get("cycle") ?? "monthly");
  redirect(`/onboarding/summary?pkg=${packageId}&cycle=${cycle}`);
}
```

- [ ] **Step 3: Paket seçim sayfası**

`apps/web/src/app/(onboarding)/onboarding/packages/page.tsx`:
```tsx
import { listActivePackages, getTryRate, convertUsdToTry, MODULES, type ModuleKey } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { choosePackage } from "../actions";

export const dynamic = "force-dynamic";

export default async function OnboardingPackagesPage() {
  const packages = await listActivePackages();
  let rate = 0; try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const moduleLabel = (k: ModuleKey) => MODULES.find((m) => m.key === k)?.label ?? k;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Paketinizi seçin</h1>
      <p className="mb-8 text-muted-foreground">İhtiyacınıza uygun paketle başlayın.</p>
      <div className="grid gap-6 sm:grid-cols-3">
        {packages.map((p) => {
          const tryM = rate ? convertUsdToTry(Number(p.priceMonthlyUsd), rate) : null;
          return (
            <form key={p.id} action={choosePackage} className="flex flex-col rounded-xl border bg-card p-6">
              <input type="hidden" name="packageId" value={p.id} />
              <input type="hidden" name="cycle" value="monthly" />
              <h3 className="font-semibold">{p.name}</h3>
              <div className="my-2 text-2xl font-bold">${p.priceMonthlyUsd}<span className="text-sm font-normal text-muted-foreground">/ay</span></div>
              {tryM !== null && <div className="mb-3 text-sm text-muted-foreground">≈ ₺{tryM.toLocaleString("tr-TR")}/ay</div>}
              <ul className="mb-6 space-y-1.5 text-sm text-muted-foreground">
                {p.modules.map((m) => <li key={m} className="flex items-center gap-1.5"><Check className="size-4 text-primary" />{moduleLabel(m)}</li>)}
              </ul>
              <Button type="submit" className="mt-auto">Seç</Button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add "apps/web/src/app/(onboarding)/layout.tsx" "apps/web/src/app/(onboarding)/onboarding/packages" "apps/web/src/app/(onboarding)/onboarding/actions.ts"
git commit -m "feat(web): onboarding shell + package selection step"
```

---

### Task 7: Özet + ödeme adımları

**Files:**
- Create: `apps/web/src/app/(onboarding)/onboarding/summary/page.tsx`
- Create: `apps/web/src/app/(onboarding)/onboarding/payment/page.tsx`
- Modify: `apps/web/src/app/(onboarding)/onboarding/actions.ts`

- [ ] **Step 1: actions.ts'e startPayment + completePayment ekle**

`onboarding/actions.ts` sonuna ekle (üstte importlar):
```ts
import { auth } from "@/auth";
import {
  getDb, getPackage, getTryRate, convertUsdToTry,
  createPendingSubscription, createOrder, updateOrderStatus, activateSubscription,
} from "@velocity/db";
import { getProvider } from "@/lib/payments";

interface Membership { tenantId: string; tenantSlug: string; role: string }
async function currentCtx() {
  const session = await auth();
  const m = ((session?.user as { memberships?: Membership[]; } | undefined)?.memberships) ?? [];
  const userId = (session?.user as { id?: string } | undefined)?.id ?? "";
  return { tenantId: m[0]?.tenantId ?? "", userId };
}

export async function startPayment(formData: FormData): Promise<void> {
  const { tenantId, userId } = await currentCtx();
  if (!tenantId) redirect("/login");
  const packageId = String(formData.get("packageId") ?? "");
  const cycle = (String(formData.get("cycle") ?? "monthly")) as "monthly" | "yearly";
  const pkg = await getPackage(packageId);
  if (!pkg) redirect("/onboarding/packages");

  const usd = cycle === "yearly" ? pkg.priceYearlyUsd : pkg.priceMonthlyUsd;
  let rate = 0; try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  if (!rate) redirect("/onboarding/summary?pkg=" + packageId + "&cycle=" + cycle + "&err=fx");
  const tryAmount = convertUsdToTry(Number(usd), rate).toFixed(2);

  const sub = await createPendingSubscription({
    tenantId, packageId, billingCycle: cycle,
    priceUsd: usd, priceTryLocked: tryAmount, fxRate: rate.toFixed(6), fxSource: "tcmb",
  }, getDb());
  const order = await createOrder({
    tenantId, userId, subscriptionId: sub.id, provider: (await getProvider()).kind,
    amountUsd: usd, amountTry: tryAmount, fxRate: rate.toFixed(6),
  }, getDb());
  redirect(`/onboarding/payment?order=${order.id}&sub=${sub.id}`);
}

export async function completePayment(formData: FormData): Promise<void> {
  const orderId = String(formData.get("orderId") ?? "");
  const subId = String(formData.get("subId") ?? "");
  const outcome = String(formData.get("outcome") ?? "failure");
  const provider = await getProvider();
  const result = await provider.verify({ outcome });
  if (result.status === "success") {
    await updateOrderStatus(orderId, { status: "success", providerRef: result.providerRef }, getDb());
    await activateSubscription(subId, getDb());
    redirect("/onboarding/company");
  }
  await updateOrderStatus(orderId, { status: "failed", errorCode: result.errorCode, errorMessage: result.errorMessage }, getDb());
  redirect(`/onboarding/payment?order=${orderId}&sub=${subId}&err=1`);
}
```

- [ ] **Step 2: Özet sayfası**

`apps/web/src/app/(onboarding)/onboarding/summary/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import { getPackage, getTryRate, convertUsdToTry, MODULES, type ModuleKey } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { startPayment } from "../actions";

export const dynamic = "force-dynamic";

export default async function SummaryPage({ searchParams }: { searchParams: Promise<{ pkg?: string; cycle?: string }> }) {
  const { pkg: pkgId, cycle = "monthly" } = await searchParams;
  if (!pkgId) notFound();
  const pkg = await getPackage(pkgId);
  if (!pkg) notFound();
  const usd = cycle === "yearly" ? pkg.priceYearlyUsd : pkg.priceMonthlyUsd;
  let rate = 0; try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const tryAmount = rate ? convertUsdToTry(Number(usd), rate) : null;
  const moduleLabel = (k: ModuleKey) => MODULES.find((m) => m.key === k)?.label ?? k;

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Sipariş Özeti</h1>
      <Card>
        <CardHeader><CardTitle>{pkg.name} — {cycle === "yearly" ? "Yıllık" : "Aylık"}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex justify-between"><span className="text-muted-foreground">Fiyat (USD)</span><span>${usd}</span></div>
          <div className="flex justify-between font-semibold"><span>Ödenecek (TRY)</span><span>{tryAmount !== null ? `₺${tryAmount.toLocaleString("tr-TR")}` : "Kur alınamadı"}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Kullanım süresi</span><span>{cycle === "yearly" ? "12 ay" : "1 ay"}</span></div>
          <div>
            <div className="mb-1 text-sm text-muted-foreground">İçerilen modüller</div>
            <div className="flex flex-wrap gap-1.5">{pkg.modules.map((m) => <span key={m} className="rounded bg-secondary px-2 py-0.5 text-xs">{moduleLabel(m)}</span>)}</div>
          </div>
          <form action={startPayment} className="pt-2">
            <input type="hidden" name="packageId" value={pkg.id} />
            <input type="hidden" name="cycle" value={cycle} />
            <Button type="submit" className="w-full" disabled={tryAmount === null}>Ödeme Yap</Button>
          </form>
          {tryAmount === null && <p className="text-sm text-destructive">TCMB kuru alınamadı; lütfen sonra tekrar deneyin.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: Ödeme sayfası (sandbox)**

`apps/web/src/app/(onboarding)/onboarding/payment/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { completePayment } from "../actions";

export const dynamic = "force-dynamic";

export default async function PaymentPage({ searchParams }: { searchParams: Promise<{ order?: string; sub?: string; err?: string }> }) {
  const { order, sub, err } = await searchParams;
  if (!order || !sub) notFound();
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Ödeme</h1>
      <Card>
        <CardHeader><CardTitle>Sandbox Ödeme</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Gerçek ödeme sağlayıcısı (iyzico/PayTR) yapılandırılana kadar test amaçlı sandbox kullanılır.</p>
          {err && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">Ödeme başarısız oldu. Tekrar deneyin.</div>}
          <div className="flex gap-2">
            <form action={completePayment} className="flex-1">
              <input type="hidden" name="orderId" value={order} />
              <input type="hidden" name="subId" value={sub} />
              <input type="hidden" name="outcome" value="success" />
              <Button type="submit" className="w-full">Başarılı Öde</Button>
            </form>
            <form action={completePayment} className="flex-1">
              <input type="hidden" name="orderId" value={order} />
              <input type="hidden" name="subId" value={sub} />
              <input type="hidden" name="outcome" value="failure" />
              <Button type="submit" variant="outline" className="w-full">Başarısız (test)</Button>
            </form>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 4: Tarayıcıda doğrula (kısmi)**

Preview restart → yeni kayıt (sade form) → paket seç → özet (TRY) → "Ödeme Yap" → sandbox → "Başarılı Öde" → /onboarding/company'ye yönlenir. DB: `select status from subscriptions order by created_at desc limit 1;` → `active`; `select status from payment_orders ...` → `success`.

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/(onboarding)/onboarding/summary" "apps/web/src/app/(onboarding)/onboarding/payment" "apps/web/src/app/(onboarding)/onboarding/actions.ts"
git commit -m "feat(web): onboarding summary + sandbox payment steps"
```

---

### Task 8: Fatura/şirket adımı + aktivasyon

**Files:**
- Create: `apps/web/src/app/(onboarding)/onboarding/company/page.tsx`
- Modify: `apps/web/src/app/(onboarding)/onboarding/actions.ts`

- [ ] **Step 1: actions.ts'e saveCompany ekle**

`onboarding/actions.ts` sonuna ekle (üstte `upsertCompanyProfile`, `schema`, `eq` importları):
```ts
import { upsertCompanyProfile, schema } from "@velocity/db";
import { eq } from "drizzle-orm";

export async function saveCompany(formData: FormData): Promise<void> {
  const { tenantId } = await currentCtx();
  if (!tenantId) redirect("/login");
  await upsertCompanyProfile({
    tenantId,
    legalName: String(formData.get("legalName") ?? "").trim(),
    taxOffice: String(formData.get("taxOffice") ?? "").trim(),
    taxNumber: String(formData.get("taxNumber") ?? "").trim(),
    website: String(formData.get("website") ?? "") || null,
    billingAddress: String(formData.get("billingAddress") ?? "").trim(),
    city: String(formData.get("city") ?? "").trim(),
    district: String(formData.get("district") ?? "") || null,
    postalCode: String(formData.get("postalCode") ?? "") || null,
    phone: String(formData.get("phone") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
  }, getDb());
  await getDb().update(schema.tenants).set({ status: "active", updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
  redirect("/dashboard");
}
```

- [ ] **Step 2: Şirket bilgileri sayfası**

`apps/web/src/app/(onboarding)/onboarding/company/page.tsx`:
```tsx
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { saveCompany } from "../actions";

export default function CompanyPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Fatura & Şirket Bilgileri</h1>
      <p className="mb-6 text-muted-foreground">Faturalandırma için resmi bilgilerinizi girin.</p>
      <Card><CardContent>
        <form action={saveCompany} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="legalName">Resmi Şirket Ünvanı</Label><Input id="legalName" name="legalName" required /></div>
          <div className="space-y-1.5"><Label htmlFor="taxOffice">Vergi Dairesi</Label><Input id="taxOffice" name="taxOffice" required /></div>
          <div className="space-y-1.5"><Label htmlFor="taxNumber">Vergi / TC No</Label><Input id="taxNumber" name="taxNumber" required /></div>
          <div className="space-y-1.5"><Label htmlFor="website">Web Sitesi</Label><Input id="website" name="website" /></div>
          <div className="space-y-1.5"><Label htmlFor="phone">Telefon</Label><Input id="phone" name="phone" required /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="billingAddress">Fatura Adresi</Label><Input id="billingAddress" name="billingAddress" required /></div>
          <div className="space-y-1.5"><Label htmlFor="city">İl</Label><Input id="city" name="city" required /></div>
          <div className="space-y-1.5"><Label htmlFor="district">İlçe</Label><Input id="district" name="district" /></div>
          <div className="space-y-1.5"><Label htmlFor="postalCode">Posta Kodu</Label><Input id="postalCode" name="postalCode" /></div>
          <div className="space-y-1.5"><Label htmlFor="email">Fatura E-postası</Label><Input id="email" name="email" type="email" required /></div>
          <div className="sm:col-span-2 flex justify-end"><Button type="submit">Tamamla ve Başla</Button></div>
        </form>
      </CardContent></Card>
    </div>
  );
}
```

- [ ] **Step 3: Tarayıcıda doğrula (uçtan uca)**

Önceki adımdan devam → şirket formunu doldur → "Tamamla ve Başla" → `/dashboard`. DB: `select status from tenants where id=...;` → `active`; `select legal_name from company_profiles ...` → girilen ünvan.

- [ ] **Step 4: Commit**

```bash
git add "apps/web/src/app/(onboarding)/onboarding/company" "apps/web/src/app/(onboarding)/onboarding/actions.ts"
git commit -m "feat(web): onboarding company info step + tenant activation"
```

---

### Task 9: Dashboard guard — aktif olmayan tenant'ı onboarding'e yönlendir

**Files:**
- Modify: `apps/web/src/app/(with-layout)/layout.tsx`

- [ ] **Step 1: AppShell'den önce onboarding kontrolü**

`(with-layout)/layout.tsx`'i guard ekleyecek şekilde değiştir:
```tsx
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { auth } from "@/auth";
import { resolveOnboarding } from "@/lib/onboarding";

export default async function WithLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  const isAdmin = (session?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin;
  if (!isAdmin) {
    const { tenantId, step } = await resolveOnboarding();
    if (tenantId && step !== "done") {
      redirect(step === "company" ? "/onboarding/company" : step === "payment" ? "/onboarding/packages" : "/onboarding/packages");
    }
  }
  return <AppShell>{children}</AppShell>;
}
```

> Not: Platform admin (boss@acme.com gibi) onboarding'e tabi değildir. Mevcut seed tenant'ı `active` olduğundan admin akışı bozulmaz.

- [ ] **Step 2: Tarayıcıda doğrula**

Onboarding'i tamamlamamış yeni kullanıcı `/dashboard`'a gitmeye çalışınca `/onboarding/packages`'e yönlenir; tamamlayınca dashboard açılır. Admin etkilenmez.

- [ ] **Step 3: Commit**

```bash
git add "apps/web/src/app/(with-layout)/layout.tsx"
git commit -m "feat(web): route incomplete tenants to onboarding"
```

---

## Part D — Provizyonlar (admin)

### Task 10: Provizyonlar DataGrid

**Files:**
- Modify: `apps/web/src/components/layout/nav-data.ts`
- Create: `apps/web/src/app/(with-layout)/admin/provisions/actions.ts`
- Create: `apps/web/src/app/(with-layout)/admin/provisions/ProvisionsGrid.tsx`
- Create: `apps/web/src/app/(with-layout)/admin/provisions/page.tsx`

- [ ] **Step 1: adminNav'a Provizyonlar ekle**

`nav-data.ts` import'a `Receipt` ekle, adminNav'a "Genel Ayarlar"dan önce:
```ts
  { label: "Provizyonlar", href: "/admin/provisions", icon: Receipt },
```

- [ ] **Step 2: actions.ts**

```ts
"use server";
import { listOrdersPage, type OrderRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchProvisionsPage(q: DataGridQuery): Promise<{ rows: OrderRow[]; total: number }> {
  await requirePlatformAdmin();
  return listOrdersPage({ pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined });
}
```

- [ ] **Step 3: ProvisionsGrid.tsx**

```tsx
"use client";
import React, { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { OrderRow } from "@velocity/db";
import { DataGrid } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { fetchProvisionsPage } from "./actions";

const statusBadge: Record<string, React.ReactNode> = {
  success: <Badge variant="success">Başarılı</Badge>,
  failed: <Badge variant="destructive">Başarısız</Badge>,
  initiated: <Badge variant="secondary">Başlatıldı</Badge>,
  pending: <Badge variant="secondary">Beklemede</Badge>,
  refunded: <Badge variant="outline">İade</Badge>,
};

export function ProvisionsGrid() {
  const columns = useMemo<ColumnDef<OrderRow, unknown>[]>(() => [
    { accessorKey: "createdAt", header: "Tarih", enableSorting: false, cell: ({ getValue }) => new Date(getValue() as string).toLocaleString("tr-TR") },
    { accessorKey: "provider", header: "Sağlayıcı", enableSorting: false },
    { accessorKey: "amountTry", header: "Tutar (TRY)", enableSorting: false, cell: ({ getValue }) => `₺${getValue()}` },
    { accessorKey: "amountUsd", header: "USD", enableSorting: false, cell: ({ getValue }) => `$${getValue()}` },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ getValue }) => statusBadge[getValue() as string] ?? String(getValue()) },
    { accessorKey: "errorCode", header: "Hata", enableSorting: false, cell: ({ getValue }) => (getValue() as string) ?? "—" },
  ], []);
  return <DataGrid<OrderRow> columns={columns} fetcher={fetchProvisionsPage} getRowId={(o) => o.id} searchPlaceholder="Ara…" />;
}
```

- [ ] **Step 4: page.tsx**

```tsx
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ProvisionsGrid } from "./ProvisionsGrid";

export default function AdminProvisionsPage() {
  return (
    <div>
      <PageHeader title="Provizyonlar" parent="Yönetim" parentHref="/admin" />
      <Card><CardContent><ProvisionsGrid /></CardContent></Card>
    </div>
  );
}
```

- [ ] **Step 5: Tarayıcıda doğrula**

`/admin/provisions` → onboarding'de oluşan ödeme denemeleri (başarılı/başarısız) listede; durum rozetleri + hata kodu görünür.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/layout/nav-data.ts "apps/web/src/app/(with-layout)/admin/provisions"
git commit -m "feat(web): admin provisions (payment orders) DataGrid"
```

---

## Self-review notları

- **Spec kapsamı:** §8 Onboarding → Task 5–9; §9 Ödeme/Provizyon → Task 4, 7, 10; veri modeli §4.2–4.4 → Task 1–2; register sadeleştirme §8 → Task 3, 5.
- **Tip tutarlılığı:** `SubscriptionRow/CreateSubscriptionInput`, `OrderRow/CreateOrderInput/OrdersPageQuery`, `CompanyProfileRow/CompanyProfileInput`, `PaymentProvider/CheckoutRequest/VerifyResult`, `resolveOnboarding` tüm task'larda tutarlı. `getProvider().kind` → order.provider ile aynı enum.
- **session.user.id:** `currentCtx` `session.user.id` okur; Auth.js jwt callback'inin `id`'yi session'a koyduğu varsayılır. Koymuyorsa Task 7 Step 1'de membership üzerinden userId alınamaz — **gerekirse** auth callback'ine `session.user.id = token.sub` eklenir (küçük düzeltme, yürütmede doğrulanır).
- **RLS:** billing tabloları RLS'siz; yazımlar `getDb()` (superuser) ile, okumalar admin guard veya session.tenantId eşleşmesiyle.
- **iyzico/paytr:** bilinçli stub; sandbox uçtan uca çalışır.

## Build doğrulaması (plan sonu)

- [ ] `pnpm --filter @velocity/db test` ve `pnpm --filter @velocity/auth test` → PASS
- [ ] `pnpm --filter @velocity/web build` → yeşil
- [ ] Tarayıcı: kayıt → paket → özet → sandbox ödeme → şirket → dashboard; Provizyonlar listesi
