# Tema Ayarları + Üyelik Paketleri (Dilim 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Platform genelinde primary/secondary tema rengi ayarlanabilir hale gelir; admin paket (modül + limit + USD fiyat) tanımlar; public fiyatlandırma paketleri TRY karşılığıyla gösterir.

**Architecture:** `@velocity/db`'ye tema kolonları, modül/limit sabitleri, `packages` tablosu, `packages.ts` ve `fx.ts` modülleri eklenir (RLS yok — global, `platform_settings` deseni). UI: Genel Ayarlar'a Tema sekmesi, root layout'ta CSS değişkeni enjeksiyonu, admin Paketler DataGrid + form sayfaları, public fiyatlandırma. Tema ve paket tabloları platform admin tarafından yönetilir (`requirePlatformAdmin`).

**Tech Stack:** Drizzle/Postgres, drizzle-kit migrations, Testcontainers+Vitest, Next 16 server actions, shadcn/ui, TanStack DataGrid.

Bu plan, `docs/superpowers/specs/2026-06-29-membership-packages-and-theme-design.md` spec'inin **Tema (madde 1)** ve **Paketler (madde 2: B1+B2)** dilimlerini kapsar. İçerikler, Onboarding ve Ödeme/Provizyon ayrı planlara bırakılır.

---

## Dosya yapısı

**Oluşturulacak:**
- `packages/db/src/catalog.ts` — `MODULES`, `LIMITS` sabitleri + `ModuleKey`/`LimitKey` tipleri
- `packages/db/src/schema/billing.ts` — `packages` tablosu (+ enum'lar)
- `packages/db/src/packages.ts` — paket CRUD + listeleme
- `packages/db/src/fx.ts` — TCMB USD→TRY kuru + parser
- `packages/db/test/packages.test.ts` — paket modülü testleri
- `packages/db/test/fx.test.ts` — TCMB parser testi
- `packages/db/test/catalog.test.ts` — sabitlerin şekli
- `apps/web/src/lib/theme.ts` — hex→CSS değişkenleri yardımcıları
- `apps/web/src/components/ThemeStyle.tsx` — `<style>` enjeksiyonu (server)
- `apps/web/src/app/(with-layout)/admin/packages/page.tsx` — Paketler listesi
- `apps/web/src/app/(with-layout)/admin/packages/actions.ts` — liste/sil action
- `apps/web/src/app/(with-layout)/admin/packages/PackagesGrid.tsx` — DataGrid (client)
- `apps/web/src/app/(with-layout)/admin/packages/new/page.tsx` — yeni paket
- `apps/web/src/app/(with-layout)/admin/packages/[id]/page.tsx` — paket düzenle
- `apps/web/src/app/(with-layout)/admin/packages/PackageForm.tsx` — form (client)
- `apps/web/src/app/(with-layout)/admin/packages/formActions.ts` — kaydet action

**Değiştirilecek:**
- `packages/db/src/schema/foundation.ts` — `platform_settings` += `themePrimary`, `themeSecondary`
- `packages/db/src/schema/index.ts` — `export * from "./billing"`
- `packages/db/src/settings.ts` — view/patch/update tema alanları
- `packages/db/src/index.ts` — yeni modül/şema export'ları
- `apps/web/src/app/layout.tsx` — `<ThemeStyle>` enjeksiyonu
- `apps/web/src/components/layout/app-shell.tsx` — aktif menü `bg-primary`
- `apps/web/src/app/(with-layout)/admin/settings/SettingsForm.tsx` — Tema sekmesi
- `apps/web/src/app/(with-layout)/admin/settings/actions.ts` — tema alan eşleme
- `apps/web/src/components/layout/nav-data.ts` — adminNav += Paketler
- `apps/web/src/app/(public)/fiyatlandirma/page.tsx` — paketlerden oku

---

## Part A — Tema Ayarları

### Task 1: platform_settings tema kolonları + settings modülü

**Files:**
- Modify: `packages/db/src/schema/foundation.ts:110-134`
- Modify: `packages/db/src/settings.ts`
- Test: `packages/db/test/settings.test.ts`

- [ ] **Step 1: Şemaya kolonları ekle**

`foundation.ts` içinde `platformSettings` tanımında, `updatedAt` satırından ÖNCE iki kolon ekle:

```ts
  themePrimary: text("theme_primary").notNull().default("#4f46e5"),
  themeSecondary: text("theme_secondary").notNull().default("#64748b"),
```

- [ ] **Step 2: Migration üret ve uygula**

Run:
```bash
pnpm --filter @velocity/db generate
pnpm --filter @velocity/db migrate
```
Expected: yeni `migrations/000X_*.sql` dosyası oluşur, "migrations applied" yazar.

- [ ] **Step 3: Başarısız testi yaz**

`packages/db/test/settings.test.ts` sonuna ekle:

```ts
test("theme colors default and persist", async () => {
  const { getPlatformSettings, updatePlatformSettings } = await import("../src/settings");
  const before = await getPlatformSettings(h.db);
  expect(before.themePrimary).toBe("#4f46e5");
  expect(before.themeSecondary).toBe("#64748b");
  await updatePlatformSettings({ themePrimary: "#16a34a", themeSecondary: "#0ea5e9" }, h.db);
  const after = await getPlatformSettings(h.db);
  expect(after.themePrimary).toBe("#16a34a");
  expect(after.themeSecondary).toBe("#0ea5e9");
});
```

- [ ] **Step 4: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/db test -- settings`
Expected: FAIL — `themePrimary` `PlatformSettingsView` üzerinde yok (tip hatası) / undefined.

- [ ] **Step 5: settings.ts'i güncelle**

`PlatformSettingsView` arayüzüne ekle:
```ts
  themePrimary: string;
  themeSecondary: string;
```
`PlatformSettingsPatch` arayüzüne ekle:
```ts
  themePrimary?: string;
  themeSecondary?: string;
```
`getPlatformSettings` dönüşüne ekle:
```ts
    themePrimary: r.themePrimary,
    themeSecondary: r.themeSecondary,
```
`updatePlatformSettings` içindeki `plain` dizisine `"themePrimary", "themeSecondary"` ekle:
```ts
    "paymentProvider", "paymentPublicKey", "themePrimary", "themeSecondary",
```

- [ ] **Step 6: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/db test -- settings`
Expected: PASS (tüm settings testleri).

- [ ] **Step 7: Commit**

```bash
git add packages/db
git commit -m "feat(db): add theme primary/secondary to platform settings"
```

---

### Task 2: Tema CSS enjeksiyonu + aktif menü primary

**Files:**
- Create: `apps/web/src/lib/theme.ts`
- Create: `apps/web/src/components/ThemeStyle.tsx`
- Modify: `apps/web/src/app/layout.tsx`
- Modify: `apps/web/src/components/layout/app-shell.tsx:29-34`

Bu task UI; tarayıcıda doğrulanır (DB testi yok).

- [ ] **Step 1: Renk yardımcılarını yaz**

`apps/web/src/lib/theme.ts`:
```ts
// Verilen hex için okunabilir önyüz (foreground) rengini seçer (siyah/beyaz).
function readableForeground(hex: string): string {
  const m = hex.replace("#", "");
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  // YIQ parlaklık
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 140 ? "#0a0a0a" : "#ffffff";
}

export function themeCss(primary: string, secondary: string): string {
  const pf = readableForeground(primary);
  const sf = readableForeground(secondary);
  // Hem :root hem .dark için marka rengini bağla; aktif menü primary'den gelir.
  return `:root,.dark{--primary:${primary};--primary-foreground:${pf};` +
    `--secondary:${secondary};--secondary-foreground:${sf};` +
    `--ring:${primary};--sidebar-primary:${primary};--sidebar-primary-foreground:${pf};}`;
}
```

- [ ] **Step 2: ThemeStyle bileşenini yaz**

`apps/web/src/components/ThemeStyle.tsx`:
```tsx
import { getPlatformSettings } from "@velocity/db";
import { themeCss } from "@/lib/theme";

export async function ThemeStyle() {
  let primary = "#4f46e5";
  let secondary = "#64748b";
  try {
    const s = await getPlatformSettings();
    primary = s.themePrimary;
    secondary = s.themeSecondary;
  } catch {
    // DB hazır değilse varsayılanlarla devam et
  }
  return <style id="velocity-theme" dangerouslySetInnerHTML={{ __html: themeCss(primary, secondary) }} />;
}
```

- [ ] **Step 3: Root layout'a ekle**

`apps/web/src/app/layout.tsx` içinde `<head>` yoksa, `<body>` içinde `<ClientProviders>`'tan ÖNCE render et. Üstte import ekle:
```tsx
import { ThemeStyle } from "@/components/ThemeStyle";
```
`<body ...>` açılışından hemen sonra:
```tsx
        <ThemeStyle />
```

- [ ] **Step 4: Aktif menüyü primary yap**

`app-shell.tsx` içindeki `NavLinks` aktif sınıfını değiştir (satır ~31-33):
```tsx
              active
                ? "bg-primary text-primary-foreground"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
```

- [ ] **Step 5: Tarayıcıda doğrula**

`preview_start` (web) → giriş yap → `/admin/settings` (henüz tema sekmesi yok; DB'den `update platform_settings set theme_primary='#16a34a'` ile elle değiştir) → sayfayı yenile → aktif menü ve butonların yeşile döndüğünü gör. Sonra DB'yi `#4f46e5`'e geri al.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/theme.ts apps/web/src/components/ThemeStyle.tsx apps/web/src/app/layout.tsx apps/web/src/components/layout/app-shell.tsx
git commit -m "feat(web): inject theme colors as CSS vars; active menu uses primary"
```

---

### Task 3: Genel Ayarlar'a "Tema Ayarları" sekmesi

**Files:**
- Modify: `apps/web/src/app/(with-layout)/admin/settings/SettingsForm.tsx`
- Modify: `apps/web/src/app/(with-layout)/admin/settings/actions.ts`

- [ ] **Step 1: saveSettings'e tema alanlarını ekle**

`actions.ts` içinde `updatePlatformSettings({ ... })` çağrısının sonuna ekle (kapanış `})`'dan önce):
```ts
    themePrimary: str("themePrimary") || "#4f46e5",
    themeSecondary: str("themeSecondary") || "#64748b",
```

- [ ] **Step 2: Forma sekme ekle**

`SettingsForm.tsx` içinde `tabs` dizisine yeni eleman ekle:
```tsx
    ["theme", "Tema Ayarları"],
```
Ve `payment` `TabsContent`'inden sonra yeni içerik ekle (renk girişleri; `s.themePrimary`/`s.themeSecondary` kullanır):
```tsx
            <TabsContent value="theme">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Primary Renk">
                  <div className="flex items-center gap-2">
                    <input type="color" name="themePrimary" defaultValue={s.themePrimary} className="h-9 w-12 cursor-pointer rounded border border-input bg-transparent" />
                    <Input name="themePrimaryHex" defaultValue={s.themePrimary} readOnly className="w-32" />
                  </div>
                </Field>
                <Field label="Secondary Renk">
                  <div className="flex items-center gap-2">
                    <input type="color" name="themeSecondary" defaultValue={s.themeSecondary} className="h-9 w-12 cursor-pointer rounded border border-input bg-transparent" />
                    <Input name="themeSecondaryHex" defaultValue={s.themeSecondary} readOnly className="w-32" />
                  </div>
                </Field>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">Aktif menü, butonlar ve vurgular primary renkten türetilir. Kaydettikten sonra sayfayı yenileyin.</p>
            </TabsContent>
```

> Not: `PlatformSettingsView` tipi Task 1'de `themePrimary`/`themeSecondary` kazandığı için `s.themePrimary` derlenir.

- [ ] **Step 3: Tarayıcıda doğrula**

Restart preview → `/admin/settings` → "Tema Ayarları" sekmesi → primary'i değiştir → Kaydet → "Ayarlar kaydedildi" toast → yenile → menü/buton rengi değişti. DB: `select theme_primary from platform_settings;` beklenen yeni değer.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/\(with-layout\)/admin/settings
git commit -m "feat(web): theme colors tab in admin settings"
```

---

## Part B — Modül/limit sabitleri + Paketler

### Task 4: Modül ve limit kataloğu sabitleri

**Files:**
- Create: `packages/db/src/catalog.ts`
- Modify: `packages/db/src/index.ts`
- Test: `packages/db/test/catalog.test.ts`

- [ ] **Step 1: Başarısız testi yaz**

`packages/db/test/catalog.test.ts`:
```ts
import { expect, test } from "vitest";
import { MODULES, LIMITS, type ModuleKey, type LimitKey } from "../src/catalog";

test("modules catalog has expected keys", () => {
  const keys = MODULES.map((m) => m.key);
  expect(keys).toEqual(["suppliers", "imports", "rules", "matching", "products", "channels"]);
  MODULES.forEach((m) => expect(typeof m.label).toBe("string"));
});

test("limits catalog has expected keys", () => {
  const keys = LIMITS.map((l) => l.key);
  expect(keys).toContain("maxSuppliers");
  expect(keys).toContain("maxProducts");
  expect(keys).toContain("maxChannels");
});

test("types narrow", () => {
  const m: ModuleKey = "suppliers";
  const l: LimitKey = "maxProducts";
  expect(m).toBe("suppliers");
  expect(l).toBe("maxProducts");
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/db test -- catalog`
Expected: FAIL — `../src/catalog` yok.

- [ ] **Step 3: Sabitleri yaz**

`packages/db/src/catalog.ts`:
```ts
export const MODULES = [
  { key: "suppliers", label: "Tedarikçiler" },
  { key: "imports", label: "İçe Aktarma" },
  { key: "rules", label: "Kurallar" },
  { key: "matching", label: "Eşleştirme" },
  { key: "products", label: "Ürünler" },
  { key: "channels", label: "Kanallar" },
] as const;

export const LIMITS = [
  { key: "maxSuppliers", label: "Maks. Tedarikçi" },
  { key: "maxProducts", label: "Maks. Ürün" },
  { key: "maxChannels", label: "Maks. Kanal" },
  { key: "maxImportsPerDay", label: "Günlük Maks. İçe Aktarma" },
  { key: "maxUsers", label: "Maks. Kullanıcı" },
] as const;

export type ModuleKey = (typeof MODULES)[number]["key"];
export type LimitKey = (typeof LIMITS)[number]["key"];
export type PackageLimits = Partial<Record<LimitKey, number | null>>;
```

- [ ] **Step 4: index.ts'ten export et**

`packages/db/src/index.ts` sonuna ekle:
```ts
export { MODULES, LIMITS } from "./catalog";
export type { ModuleKey, LimitKey, PackageLimits } from "./catalog";
```

- [ ] **Step 5: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/db test -- catalog`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/db/src/catalog.ts packages/db/src/index.ts packages/db/test/catalog.test.ts
git commit -m "feat(db): module & limit catalog constants"
```

---

### Task 5: packages şeması + migration

**Files:**
- Create: `packages/db/src/schema/billing.ts`
- Modify: `packages/db/src/schema/index.ts`

- [ ] **Step 1: Şemayı yaz**

`packages/db/src/schema/billing.ts`:
```ts
import { pgTable, uuid, text, boolean, integer, numeric, jsonb, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { ModuleKey, PackageLimits } from "../catalog";

export const packages = pgTable("packages", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  priceMonthlyUsd: numeric("price_monthly_usd", { precision: 10, scale: 2 }).notNull().default("0"),
  priceYearlyUsd: numeric("price_yearly_usd", { precision: 10, scale: 2 }).notNull().default("0"),
  modules: jsonb("modules").$type<ModuleKey[]>().notNull().default([]),
  limits: jsonb("limits").$type<PackageLimits>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  slugIdx: uniqueIndex("packages_slug_idx").on(t.slug),
}));
```

- [ ] **Step 2: schema/index.ts'e ekle**

```ts
export * from "./foundation";
export * from "./billing";
```

- [ ] **Step 3: Migration üret ve uygula**

Run:
```bash
pnpm --filter @velocity/db generate
pnpm --filter @velocity/db migrate
```
Expected: yeni migration dosyası; "migrations applied".

- [ ] **Step 4: Commit**

```bash
git add packages/db/src/schema migrations packages/db/migrations
git commit -m "feat(db): packages table schema + migration"
```

---

### Task 6: packages db modülü (CRUD + listeleme)

**Files:**
- Create: `packages/db/src/packages.ts`
- Modify: `packages/db/src/index.ts`
- Test: `packages/db/test/packages.test.ts`

- [ ] **Step 1: Başarısız testi yaz**

`packages/db/test/packages.test.ts`:
```ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
beforeAll(async () => { h = await startTestDb(); }, 120_000);
afterAll(async () => { await h.stop(); });

test("create, get, update a package", async () => {
  const { createPackage, getPackage, updatePackage } = await import("../src/packages");
  const created = await createPackage({
    name: "Başlangıç", slug: "baslangic", priceMonthlyUsd: "29.00", priceYearlyUsd: "290.00",
    modules: ["suppliers", "products"], limits: { maxSuppliers: 1, maxProducts: 1000 },
  }, h.db);
  expect(created.id).toBeTruthy();

  const got = await getPackage(created.id, h.db);
  expect(got?.name).toBe("Başlangıç");
  expect(got?.modules).toContain("suppliers");
  expect(got?.limits.maxProducts).toBe(1000);

  await updatePackage(created.id, { name: "Pro", isActive: false }, h.db);
  const after = await getPackage(created.id, h.db);
  expect(after?.name).toBe("Pro");
  expect(after?.isActive).toBe(false);
});

test("list active and paged", async () => {
  const { createPackage, listActivePackages, listPackagesPage, deletePackages } = await import("../src/packages");
  const a = await createPackage({ name: "Aktif1", slug: "aktif1", isActive: true }, h.db);
  await createPackage({ name: "Pasif1", slug: "pasif1", isActive: false }, h.db);

  const active = await listActivePackages(h.db);
  expect(active.find((p) => p.slug === "aktif1")).toBeTruthy();
  expect(active.find((p) => p.slug === "pasif1")).toBeFalsy();

  const page = await listPackagesPage({ pageIndex: 0, pageSize: 10 }, h.db);
  expect(page.total).toBeGreaterThanOrEqual(2);

  await deletePackages([a.id], h.db);
  expect(await (await import("../src/packages")).getPackage(a.id, h.db)).toBeUndefined();
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/db test -- packages`
Expected: FAIL — `../src/packages` yok.

- [ ] **Step 3: Modülü yaz**

`packages/db/src/packages.ts`:
```ts
import { asc, count, desc, eq, ilike, inArray, type SQL } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import type { ModuleKey, PackageLimits } from "./catalog";

export interface PackageRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  priceMonthlyUsd: string;
  priceYearlyUsd: string;
  modules: ModuleKey[];
  limits: PackageLimits;
  createdAt: Date;
  updatedAt: Date;
}

export interface PackageInput {
  name: string;
  slug: string;
  description?: string | null;
  isActive?: boolean;
  sortOrder?: number;
  priceMonthlyUsd?: string;
  priceYearlyUsd?: string;
  modules?: ModuleKey[];
  limits?: PackageLimits;
}

export interface PackagesPageQuery {
  pageIndex: number;
  pageSize: number;
  sort?: { id: string; desc: boolean };
  search?: string;
}

export async function createPackage(input: PackageInput, db: Database = getDb()): Promise<PackageRow> {
  const [row] = await db.insert(schema.packages).values({
    name: input.name,
    slug: input.slug,
    description: input.description ?? null,
    isActive: input.isActive ?? true,
    sortOrder: input.sortOrder ?? 0,
    priceMonthlyUsd: input.priceMonthlyUsd ?? "0",
    priceYearlyUsd: input.priceYearlyUsd ?? "0",
    modules: input.modules ?? [],
    limits: input.limits ?? {},
  }).returning();
  return row as PackageRow;
}

export async function getPackage(id: string, db: Database = getDb()): Promise<PackageRow | undefined> {
  const row = await db.query.packages.findFirst({ where: eq(schema.packages.id, id) });
  return row as PackageRow | undefined;
}

export async function updatePackage(id: string, patch: Partial<PackageInput>, db: Database = getDb()): Promise<void> {
  const set: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ["name","slug","description","isActive","sortOrder","priceMonthlyUsd","priceYearlyUsd","modules","limits"] as const) {
    if (patch[k] !== undefined) set[k] = patch[k];
  }
  await db.update(schema.packages).set(set).where(eq(schema.packages.id, id));
}

export async function deletePackages(ids: string[], db: Database = getDb()): Promise<void> {
  if (ids.length === 0) return;
  await db.delete(schema.packages).where(inArray(schema.packages.id, ids));
}

export async function listActivePackages(db: Database = getDb()): Promise<PackageRow[]> {
  const rows = await db.select().from(schema.packages)
    .where(eq(schema.packages.isActive, true))
    .orderBy(asc(schema.packages.sortOrder), asc(schema.packages.priceMonthlyUsd));
  return rows as PackageRow[];
}

export async function listPackagesPage(q: PackagesPageQuery, db: Database = getDb()): Promise<{ rows: PackageRow[]; total: number }> {
  const where: SQL | undefined = q.search ? ilike(schema.packages.name, `%${q.search}%`) : undefined;
  const [{ value: total }] = await db.select({ value: count() }).from(schema.packages).where(where);
  const orderCol = q.sort?.id === "name" ? schema.packages.name : schema.packages.sortOrder;
  const order = q.sort?.desc ? desc(orderCol) : asc(orderCol);
  const rows = await db.select().from(schema.packages).where(where)
    .orderBy(order).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
  return { rows: rows as PackageRow[], total };
}
```

- [ ] **Step 4: index.ts'ten export et**

`packages/db/src/index.ts` sonuna ekle:
```ts
export { createPackage, getPackage, updatePackage, deletePackages, listActivePackages, listPackagesPage } from "./packages";
export type { PackageRow, PackageInput, PackagesPageQuery } from "./packages";
```

- [ ] **Step 5: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/db test -- packages`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/db/src/packages.ts packages/db/src/index.ts packages/db/test/packages.test.ts
git commit -m "feat(db): packages CRUD + listing module"
```

---

### Task 7: TCMB döviz kuru (fx)

**Files:**
- Create: `packages/db/src/fx.ts`
- Modify: `packages/db/src/index.ts`
- Test: `packages/db/test/fx.test.ts`

- [ ] **Step 1: Başarısız testi yaz**

`packages/db/test/fx.test.ts`:
```ts
import { expect, test } from "vitest";
import { parseTcmbUsdTry, convertUsdToTry } from "../src/fx";

const SAMPLE = `<?xml version="1.0"?><Tarih_Date>
<Currency CrossOrder="0" Kod="USD" CurrencyCode="USD">
<ForexBuying>32.1000</ForexBuying><ForexSelling>32.5000</ForexSelling>
</Currency>
<Currency Kod="EUR" CurrencyCode="EUR"><ForexSelling>35.0000</ForexSelling></Currency>
</Tarih_Date>`;

test("parses USD ForexSelling from TCMB xml", () => {
  expect(parseTcmbUsdTry(SAMPLE)).toBeCloseTo(32.5, 4);
});

test("convert multiplies and rounds to 2 decimals", () => {
  expect(convertUsdToTry(29, 32.5)).toBe(942.5);
  expect(convertUsdToTry(10.005, 2)).toBe(20.01);
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `pnpm --filter @velocity/db test -- fx`
Expected: FAIL — `../src/fx` yok.

- [ ] **Step 3: fx modülünü yaz**

`packages/db/src/fx.ts`:
```ts
const TCMB_URL = "https://www.tcmb.gov.tr/kurlar/today.xml";

/** TCMB today.xml içinden USD ForexSelling değerini çeker. */
export function parseTcmbUsdTry(xml: string): number {
  const block = xml.match(/<Currency[^>]*CurrencyCode="USD"[\s\S]*?<\/Currency>/i)?.[0];
  if (!block) throw new Error("USD bloğu bulunamadı");
  const sell = block.match(/<ForexSelling>([\d.]+)<\/ForexSelling>/i)?.[1];
  if (!sell) throw new Error("ForexSelling bulunamadı");
  const n = Number(sell);
  if (!Number.isFinite(n) || n <= 0) throw new Error("Geçersiz kur");
  return n;
}

export function convertUsdToTry(usd: number, rate: number): number {
  return Math.round(usd * rate * 100) / 100;
}

/** Canlı TCMB kuru (USD→TRY ForexSelling). Ağ hatasında throw eder. */
export async function getTryRate(fetchImpl: typeof fetch = fetch): Promise<{ rate: number; source: string }> {
  const res = await fetchImpl(TCMB_URL);
  if (!res.ok) throw new Error(`TCMB ${res.status}`);
  const xml = await res.text();
  return { rate: parseTcmbUsdTry(xml), source: "tcmb" };
}
```

- [ ] **Step 4: index.ts'ten export et**

```ts
export { parseTcmbUsdTry, convertUsdToTry, getTryRate } from "./fx";
```

- [ ] **Step 5: Testin geçtiğini gör**

Run: `pnpm --filter @velocity/db test -- fx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/db/src/fx.ts packages/db/src/index.ts packages/db/test/fx.test.ts
git commit -m "feat(db): TCMB USD->TRY fx module"
```

---

### Task 8: Paketler admin — liste (DataGrid)

**Files:**
- Modify: `apps/web/src/components/layout/nav-data.ts`
- Create: `apps/web/src/app/(with-layout)/admin/packages/actions.ts`
- Create: `apps/web/src/app/(with-layout)/admin/packages/PackagesGrid.tsx`
- Create: `apps/web/src/app/(with-layout)/admin/packages/page.tsx`

- [ ] **Step 1: adminNav'a Paketler ekle**

`nav-data.ts` içinde import satırına `Package` ikonu ekle ve `adminNav` dizisine "Genel Ayarlar"dan ÖNCE ekle:
```ts
  { label: "Paketler", href: "/admin/packages", icon: Package },
```
(import: `import { ..., Package } from "lucide-react";`)

- [ ] **Step 2: Liste/sil action'larını yaz**

`apps/web/src/app/(with-layout)/admin/packages/actions.ts`:
```ts
"use server";
import { listPackagesPage, deletePackages as dbDelete, type PackageRow } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import type { DataGridQuery } from "@/components/common/DataGrid";

export async function fetchPackagesPage(q: DataGridQuery): Promise<{ rows: PackageRow[]; total: number }> {
  await requirePlatformAdmin();
  return listPackagesPage({ pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], search: q.globalFilter || undefined });
}

export async function deletePackages(ids: string[]): Promise<void> {
  await requirePlatformAdmin();
  await dbDelete(ids);
}
```

- [ ] **Step 3: DataGrid client bileşeni**

`apps/web/src/app/(with-layout)/admin/packages/PackagesGrid.tsx`:
```tsx
"use client";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import type { PackageRow } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { confirmDialog } from "@/lib/confirm";
import { fetchPackagesPage, deletePackages } from "./actions";

export function PackagesGrid() {
  const router = useRouter();
  const [reloadKey, setReloadKey] = useState(0);
  const columns = useMemo<ColumnDef<PackageRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ad" },
    { accessorKey: "priceMonthlyUsd", header: "Aylık (USD)", enableSorting: false, cell: ({ getValue }) => `$${getValue()}` },
    { accessorKey: "priceYearlyUsd", header: "Yıllık (USD)", enableSorting: false, cell: ({ getValue }) => `$${getValue()}` },
    { accessorKey: "modules", header: "Modül", enableSorting: false, cell: ({ getValue }) => (getValue() as string[]).length },
    { accessorKey: "isActive", header: "Durum", enableSorting: false, cell: ({ getValue }) => getValue() ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
  ], []);

  const rowActions = (p: PackageRow): RowAction[] => [
    { label: "Düzenle", onClick: () => router.push(`/admin/packages/${p.id}`) },
    { label: "Sil", danger: true, onClick: async () => {
      if (!(await confirmDialog({ text: `${p.name} silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
      try { await deletePackages([p.id]); toast.success("Silindi"); setReloadKey((k) => k + 1); }
      catch { toast.error("İşlem başarısız"); }
    } },
  ];

  return (
    <DataGrid<PackageRow>
      columns={columns}
      fetcher={fetchPackagesPage}
      getRowId={(p) => p.id}
      rowActions={rowActions}
      reloadKey={reloadKey}
      searchPlaceholder="Paket ara…"
    />
  );
}
```

- [ ] **Step 4: Liste sayfası**

`apps/web/src/app/(with-layout)/admin/packages/page.tsx`:
```tsx
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PackagesGrid } from "./PackagesGrid";

export default function AdminPackagesPage() {
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <PageHeader title="Paketler" parent="Yönetim" parentHref="/admin" />
        <Button asChild><Link href="/admin/packages/new">Yeni Paket</Link></Button>
      </div>
      <Card><CardContent><PackagesGrid /></CardContent></Card>
    </div>
  );
}
```

- [ ] **Step 5: Tarayıcıda doğrula**

Restart preview → `/admin/packages` → boş grid + "Yeni Paket" butonu görünür, hata yok (`preview_console_logs` error = boş).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/layout/nav-data.ts apps/web/src/app/\(with-layout\)/admin/packages
git commit -m "feat(web): admin packages list (DataGrid) + nav entry"
```

---

### Task 9: Paketler admin — oluştur/düzenle formu

**Files:**
- Create: `apps/web/src/app/(with-layout)/admin/packages/formActions.ts`
- Create: `apps/web/src/app/(with-layout)/admin/packages/PackageForm.tsx`
- Create: `apps/web/src/app/(with-layout)/admin/packages/new/page.tsx`
- Create: `apps/web/src/app/(with-layout)/admin/packages/[id]/page.tsx`

- [ ] **Step 1: Kaydet action'ı**

`apps/web/src/app/(with-layout)/admin/packages/formActions.ts`:
```ts
"use server";
import { redirect } from "next/navigation";
import { createPackage, updatePackage, MODULES, LIMITS, type ModuleKey, type PackageLimits } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

function slugify(s: string): string {
  return s.toLowerCase().replace(/ı/g, "i").replace(/[ğ]/g, "g").replace(/[ü]/g, "u")
    .replace(/[ş]/g, "s").replace(/[ö]/g, "o").replace(/[ç]/g, "c")
    .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function savePackage(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const modules = MODULES.map((m) => m.key).filter((k) => formData.get(`mod_${k}`) === "on") as ModuleKey[];
  const limits: PackageLimits = {};
  for (const l of LIMITS) {
    const v = String(formData.get(`lim_${l.key}`) ?? "").trim();
    limits[l.key] = v === "" ? null : Number(v);
  }
  const data = {
    name,
    slug: slugify(name),
    description: String(formData.get("description") ?? "") || null,
    isActive: formData.get("isActive") === "on",
    priceMonthlyUsd: String(formData.get("priceMonthlyUsd") ?? "0") || "0",
    priceYearlyUsd: String(formData.get("priceYearlyUsd") ?? "0") || "0",
    modules,
    limits,
  };
  if (id) await updatePackage(id, data);
  else await createPackage(data);
  redirect("/admin/packages");
}
```

- [ ] **Step 2: Form bileşeni**

`apps/web/src/app/(with-layout)/admin/packages/PackageForm.tsx`:
```tsx
"use client";
import React, { useState } from "react";
import { MODULES, LIMITS, type PackageRow } from "@velocity/db";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { savePackage } from "./formActions";

export function PackageForm({ pkg }: { pkg?: PackageRow }) {
  const [saving, setSaving] = useState(false);
  return (
    <form action={async (fd) => { setSaving(true); await savePackage(fd); }} className="space-y-6">
      {pkg && <input type="hidden" name="id" value={pkg.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="name">Ad</Label><Input id="name" name="name" defaultValue={pkg?.name} required /></div>
        <div className="flex items-center gap-3 pt-6"><Switch id="isActive" name="isActive" defaultChecked={pkg?.isActive ?? true} /><Label htmlFor="isActive">Aktif</Label></div>
        <div className="space-y-1.5"><Label htmlFor="priceMonthlyUsd">Aylık (USD)</Label><Input id="priceMonthlyUsd" name="priceMonthlyUsd" type="number" step="0.01" defaultValue={pkg?.priceMonthlyUsd ?? "0"} /></div>
        <div className="space-y-1.5"><Label htmlFor="priceYearlyUsd">Yıllık (USD)</Label><Input id="priceYearlyUsd" name="priceYearlyUsd" type="number" step="0.01" defaultValue={pkg?.priceYearlyUsd ?? "0"} /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="description">Açıklama</Label><Input id="description" name="description" defaultValue={pkg?.description ?? ""} /></div>
      </div>

      <div>
        <h3 className="mb-2 font-medium">Modüller</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          {MODULES.map((m) => (
            <label key={m.key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name={`mod_${m.key}`} defaultChecked={pkg?.modules.includes(m.key)} className="size-4 rounded border-input accent-primary" />
              {m.label}
            </label>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 font-medium">Limitler <span className="text-sm font-normal text-muted-foreground">(boş = sınırsız)</span></h3>
        <div className="grid gap-4 sm:grid-cols-3">
          {LIMITS.map((l) => (
            <div key={l.key} className="space-y-1.5">
              <Label htmlFor={`lim_${l.key}`}>{l.label}</Label>
              <Input id={`lim_${l.key}`} name={`lim_${l.key}`} type="number" min="0" defaultValue={pkg?.limits[l.key] ?? ""} />
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </form>
  );
}
```

- [ ] **Step 3: Yeni sayfa**

`apps/web/src/app/(with-layout)/admin/packages/new/page.tsx`:
```tsx
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PackageForm } from "../PackageForm";

export default function NewPackagePage() {
  return (
    <div>
      <PageHeader title="Yeni Paket" parent="Paketler" parentHref="/admin/packages" />
      <Card><CardContent><PackageForm /></CardContent></Card>
    </div>
  );
}
```

- [ ] **Step 4: Düzenle sayfası**

`apps/web/src/app/(with-layout)/admin/packages/[id]/page.tsx`:
```tsx
import { notFound } from "next/navigation";
import { getPackage } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PackageForm } from "../PackageForm";

export default async function EditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  const pkg = await getPackage(id);
  if (!pkg) notFound();
  return (
    <div>
      <PageHeader title="Paketi Düzenle" parent="Paketler" parentHref="/admin/packages" />
      <Card><CardContent><PackageForm pkg={pkg} /></CardContent></Card>
    </div>
  );
}
```

- [ ] **Step 5: Tarayıcıda doğrula (uçtan uca)**

Restart preview → `/admin/packages/new` → ad, fiyatlar, modül seçimi, limit gir → Kaydet → `/admin/packages`'a döner, grid'de yeni paket görünür. DB: `select name, modules, limits from packages;` beklenen değerler. Düzenle → değiştir → kaydet → güncellenir. Sil → SweetAlert → silinir.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/app/\(with-layout\)/admin/packages
git commit -m "feat(web): admin package create/edit form (modules + limits + USD prices)"
```

---

### Task 10: Public Fiyatlandırma — paketlerden oku (USD + TRY)

**Files:**
- Modify: `apps/web/src/app/(public)/fiyatlandirma/page.tsx`

- [ ] **Step 1: Sayfayı paketlerden besle**

`apps/web/src/app/(public)/fiyatlandirma/page.tsx` tamamını değiştir:
```tsx
import Link from "next/link";
import { Check } from "lucide-react";
import { listActivePackages, getTryRate, convertUsdToTry, MODULES, type ModuleKey } from "@velocity/db";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const packages = await listActivePackages();
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const moduleLabel = (k: ModuleKey) => MODULES.find((m) => m.key === k)?.label ?? k;

  if (packages.length === 0) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Fiyatlandırma</h1>
        <p className="mt-4 text-muted-foreground">Paketler yakında yayınlanacak.</p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-16">
      <h1 className="mb-10 text-center text-2xl font-bold tracking-tight">Fiyatlandırma</h1>
      <div className="grid gap-6 sm:grid-cols-3">
        {packages.map((p) => {
          const tryMonthly = rate ? convertUsdToTry(Number(p.priceMonthlyUsd), rate) : null;
          return (
            <div key={p.id} className="flex flex-col rounded-xl border bg-card p-6 text-center">
              <h3 className="font-semibold">{p.name}</h3>
              <div className="my-3 text-3xl font-bold">${p.priceMonthlyUsd}<span className="text-sm font-normal text-muted-foreground">/ay</span></div>
              {tryMonthly !== null && <div className="-mt-2 mb-3 text-sm text-muted-foreground">≈ ₺{tryMonthly.toLocaleString("tr-TR")}/ay</div>}
              {p.description && <p className="mb-3 text-sm text-muted-foreground">{p.description}</p>}
              <ul className="mb-6 space-y-2 text-sm text-muted-foreground">
                {p.modules.map((m) => (
                  <li key={m} className="flex items-center justify-center gap-1.5"><Check className="size-4 text-primary" />{moduleLabel(m)}</li>
                ))}
              </ul>
              <Button asChild className="mt-auto"><Link href="/register">Başla</Link></Button>
            </div>
          );
        })}
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">USD fiyatlar; ödeme TRY olarak alınır (TCMB kuru).</p>
    </section>
  );
}
```

- [ ] **Step 2: Tarayıcıda doğrula**

`/fiyatlandirma` (giriş gerektirmez) → admin'de oluşturduğun paketler kartlar halinde, USD + ≈TRY ile görünür. TCMB erişilemezse sadece USD görünür (hata yok).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/\(public\)/fiyatlandirma/page.tsx
git commit -m "feat(web): public pricing reads active packages with TRY estimate"
```

---

## Self-review notları

- **Spec kapsamı:** Tema (madde 1) → Task 1–3. Modül/limit sabitleri (B1) → Task 4. Paketler şema+modül+admin+public (B2) → Task 5–10. fx (pricing TRY için) → Task 7. İçerikler/Onboarding/Ödeme bu plana dahil DEĞİL (ayrı planlar).
- **Tip tutarlılığı:** `PackageRow.modules: ModuleKey[]`, `limits: PackageLimits` — tüm task'larda aynı. `DataGridQuery`/`RowAction` mevcut DataGrid'den. `requirePlatformAdmin` mevcut `@/lib/adminGuard`.
- **Migration adları** drizzle-kit tarafından otomatik üretilir; commit'e `packages/db/migrations` klasörü eklenir.
- **UI task'larında** birim test yok; tarayıcı + DB doğrulaması zorunlu (preview restart + tıklama + DB sorgusu).

## Build doğrulaması (plan sonu)

- [ ] `pnpm --filter @velocity/db test` → tüm DB testleri PASS
- [ ] `pnpm --filter @velocity/web build` → yeşil
- [ ] Tarayıcı: tema değişimi, paket CRUD, public fiyatlandırma uçtan uca
