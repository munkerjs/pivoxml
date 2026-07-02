# Çoklu Tedarikçi / Ürün Birleştirme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bir satılabilir ürünü (MSC) birden çok tedarikçi kaynağına bağlayıp, seçilen fiyat/stok stratejisine göre "aktif kaynak"tan fiyat ve stok türetmek; yalnız yayınlanan ürünler için barkod+trigram ile birleştirme önerileri üretip insan onayıyla birleştirmek.

**Architecture:** Yeni `msc_sources` (MSC↔feed ürünü çoklu bağ) ve `merge_suggestions` tabloları + MSC'ye `price_strategy`/`stock_strategy` kolonları. Saf (client-safe) bir "aktif kaynak çözücü" fonksiyon, kaynak listesinden stratejiye göre fiyat kaynağı + stok değeri hesaplar. Ortak çekirdek (`publishCore`) fiyat/stok hesabını bu çözücüden besler; tek kaynakta davranış birebir korunur. Eşleştirme motoru worker'da feed sonrası çalışır, önerileri kuyruğa yazar. UI: MSC detayında "Tedarikçi Kaynakları" tabı + Fiyat Kuralları altında "Birleştirme Önerileri" sayfası.

**Tech Stack:** Next 16 (App Router, server actions), Drizzle ORM + Postgres (RLS via `withTenant`), Postgres `pg_trgm`, vitest + testcontainers (db testleri), Tailwind + shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-07-03-multi-supplier-product-merge-design.md`

---

## File Structure

**Yeni dosyalar:**
- `packages/db/src/schema/merge.ts` — `msc_sources`, `merge_suggestions` tabloları + enumlar
- `packages/db/src/msc-sources.ts` — kaynak CRUD + fiyatlandırma için kaynak okuma
- `packages/db/src/merge-suggestions.ts` — öneri listeleme/durum + birleştirme işlemi (tx)
- `packages/db/src/matching.ts` — barkod + trigram aday tarama sorgusu
- `apps/web/src/lib/msc/activeSource.ts` — SAF aktif-kaynak çözücü (fiyat kaynağı + stok)
- `apps/web/src/lib/msc/activeSource.test.ts` — çözücü birim testleri (vitest)
- `apps/web/src/app/(with-layout)/msc/[id]/SourcesTab.tsx` — "Tedarikçi Kaynakları" tab bileşeni
- `apps/web/src/app/(with-layout)/msc/[id]/sourceActions.ts` — kaynak/strateji server action'ları
- `apps/web/src/app/(with-layout)/pricing-rules/merge/page.tsx` — Birleştirme Önerileri sayfası
- `apps/web/src/app/(with-layout)/pricing-rules/merge/MergeSuggestions.tsx` — istemci bileşeni
- `apps/web/src/app/(with-layout)/pricing-rules/merge/actions.ts` — öneri server action'ları

**Değişecek dosyalar:**
- `packages/db/src/schema/feeds.ts` — masterStockCards'a `price_strategy`, `stock_strategy` kolonları
- `packages/db/src/schema/index.ts` — `export * from "./merge"`
- `packages/db/src/index.ts` — yeni modüllerin barrel export'u
- `packages/db/migrations/rls/0000_rls.sql` — FOREACH dizisine `msc_sources`, `merge_suggestions`
- `apps/web/src/lib/msc/publishCore.ts` — `mscPricingOf`/`channelExVatPrice`/`channelStock` aktif kaynaktan beslenir
- `apps/web/src/lib/feeds/runEngine.ts` — feed sonrası eşleştirme taraması
- `apps/web/src/components/layout/nav-data.ts` — "Birleştirme Önerileri" nav girişi
- `apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx` — "Tedarikçi Kaynakları" tabı

---

## Task 1: `pg_trgm` uzantısı migration'ı

**Files:**
- Create: `packages/db/migrations/9999_pg_trgm.sql` (geçici; sonraki adımda birleştirilecek)

Not: Drizzle-kit uzantıyı üretmez; migrate runner RLS dosyasını her seferinde çalıştırır (`packages/db/src/migrate.ts` `0000_rls.sql`'i `client.unsafe` ile idempotent çalıştırır). Uzantıyı da idempotent kuralım.

- [ ] **Step 1: RLS dosyasının başına uzantıyı ekle (idempotent, her migrate'te çalışır)**

`packages/db/migrations/rls/0000_rls.sql` dosyasının EN BAŞINA (mevcut içerikten önce) ekle:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

- [ ] **Step 2: Uygula ve doğrula**

Run:
```bash
DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate
psql "postgres://velocity:velocity@localhost:5433/velocity" -c "select extname from pg_extension where extname='pg_trgm';"
```
Expected: `pg_trgm` satırı döner.

- [ ] **Step 3: Commit**

```bash
git add packages/db/migrations/rls/0000_rls.sql
git commit -m "feat(db): pg_trgm uzantısını etkinleştir (trigram eşleştirme için)"
```

---

## Task 2: Şema — `msc_sources`, `merge_suggestions` + MSC strateji kolonları

**Files:**
- Create: `packages/db/src/schema/merge.ts`
- Modify: `packages/db/src/schema/feeds.ts` (masterStockCards içine 2 kolon)
- Modify: `packages/db/src/schema/index.ts`

- [ ] **Step 1: Strateji enumlarını + kolonları masterStockCards'a ekle**

`packages/db/src/schema/feeds.ts` — `mscMarginType` enum tanımının hemen altına ekle:

```typescript
export const mscPriceStrategy = pgEnum("msc_price_strategy", ["cheapest", "primary", "manual"]);
export const mscStockStrategy = pgEnum("msc_stock_strategy", ["sum", "price_source", "max"]);
```

Aynı dosyada `masterStockCards` tablosunda `marginType` satırının hemen altına ekle:

```typescript
  priceStrategy: mscPriceStrategy("price_strategy").notNull().default("primary"),
  stockStrategy: mscStockStrategy("stock_strategy").notNull().default("price_source"),
```

- [ ] **Step 2: `merge.ts` şema dosyasını oluştur**

`packages/db/src/schema/merge.ts`:

```typescript
import { pgTable, pgEnum, uuid, boolean, integer, numeric, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards, feedProducts, supplierFeeds, suppliers } from "./feeds";

/** Bir MSC'nin (satılabilir ürün) bağlı olduğu tedarikçi kaynakları (feed ürünleri). */
export const mscSources = pgTable("msc_sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  feedProductId: uuid("feed_product_id").notNull().references(() => feedProducts.id, { onDelete: "cascade" }),
  feedId: uuid("feed_id").references(() => supplierFeeds.id, { onDelete: "set null" }),
  supplierId: uuid("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  isPrimary: boolean("is_primary").notNull().default(false),
  priority: integer("priority").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  mscIdx: index("msc_sources_msc_idx").on(t.mscId),
  uniq: uniqueIndex("msc_sources_msc_feed_uniq").on(t.mscId, t.feedProductId),
  // Bir feed ürünü aynı anda en fazla bir MSC'nin kaynağı olabilir.
  feedUniq: uniqueIndex("msc_sources_feed_uniq").on(t.feedProductId),
}));

export const mergeSuggestionMethod = pgEnum("merge_suggestion_method", ["barcode", "trigram"]);
export const mergeSuggestionStatus = pgEnum("merge_suggestion_status", ["pending", "merged", "rejected"]);

/** Yayınlanan bir MSC'ye eklenebilecek aday tedarikçi kaynağı önerileri. */
export const mergeSuggestions = pgTable("merge_suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  candidateFeedProductId: uuid("candidate_feed_product_id").notNull().references(() => feedProducts.id, { onDelete: "cascade" }),
  method: mergeSuggestionMethod("method").notNull(),
  score: numeric("score", { precision: 4, scale: 3 }).notNull().default("0"),
  status: mergeSuggestionStatus("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  mscIdx: index("merge_suggestions_msc_idx").on(t.mscId),
  statusIdx: index("merge_suggestions_status_idx").on(t.tenantId, t.status),
  uniq: uniqueIndex("merge_suggestions_pair_uniq").on(t.mscId, t.candidateFeedProductId),
}));
```

- [ ] **Step 3: Şema barrel'ına ekle**

`packages/db/src/schema/index.ts` — mevcut son export satırının altına:

```typescript
export * from "./merge";
```

- [ ] **Step 4: Migration üret + uygula**

Run:
```bash
pnpm --filter @velocity/db exec drizzle-kit generate
DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate
```
Expected: yeni `00xx_*.sql` üretilir, `migrations applied` yazar.

- [ ] **Step 5: RLS'e tabloları ekle + tekrar migrate**

`packages/db/migrations/rls/0000_rls.sql` — FOREACH ARRAY dizisinin sonuna (`'product_analyses'` sonrası) ekle:
```
,'msc_sources','merge_suggestions'
```

Run:
```bash
DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate
```
Expected: `migrations applied` (RLS idempotent yeniden çalışır).

- [ ] **Step 6: Typecheck + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -iE "merge|feeds.ts" | head`
Expected: çıktı yok (dokunulan dosyalarda hata yok).

```bash
git add packages/db
git commit -m "feat(db): msc_sources + merge_suggestions şeması, MSC strateji kolonları"
```

---

## Task 3: Saf aktif-kaynak çözücü (TDD)

Bu, işin kalbi ve tamamen saftır (DB import etmez) → TDD ile yazılır.

**Files:**
- Create: `apps/web/src/lib/msc/activeSource.ts`
- Test: `apps/web/src/lib/msc/activeSource.test.ts`

- [ ] **Step 1: Failing test yaz**

`apps/web/src/lib/msc/activeSource.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { netCostTRY, resolvePriceSource, resolveStock, type Source } from "./activeSource";

const src = (o: Partial<Source>): Source => ({
  feedProductId: "x", listPrice: 100, costCurrency: "TRY", fxRate: 1, discounts: [], stock: 10, isPrimary: false, priority: 0, ...o,
});

describe("netCostTRY", () => {
  it("iskontoları sırayla uygular ve kurla çarpar", () => {
    expect(netCostTRY(src({ listPrice: 100, discounts: [20, 5], fxRate: 1 }))).toBeCloseTo(76, 5); // 100*0.8*0.95
    expect(netCostTRY(src({ listPrice: 10, discounts: [], fxRate: 30 }))).toBeCloseTo(300, 5);
  });
});

describe("resolvePriceSource", () => {
  const a = src({ feedProductId: "a", listPrice: 100, stock: 5, isPrimary: true, priority: 0 });   // netCost 100
  const b = src({ feedProductId: "b", listPrice: 80, stock: 3, priority: 1 });                      // netCost 80 (en ucuz)
  const c = src({ feedProductId: "c", listPrice: 90, stock: 0, priority: 2 });                      // stok yok

  it("cheapest: stokta olan en düşük maliyetli kaynağı seçer", () => {
    expect(resolvePriceSource([a, b, c], "cheapest")?.feedProductId).toBe("b");
  });
  it("cheapest: en ucuz stokta yoksa sonraki en ucuza düşer", () => {
    expect(resolvePriceSource([a, src({ ...b, stock: 0 })], "cheapest")?.feedProductId).toBe("a");
  });
  it("primary: is_primary stokta ise onu seçer", () => {
    expect(resolvePriceSource([a, b], "primary")?.feedProductId).toBe("a");
  });
  it("primary: primary stok yoksa priority sırasında sonrakine düşer", () => {
    expect(resolvePriceSource([src({ ...a, stock: 0 }), b], "primary")?.feedProductId).toBe("b");
  });
  it("manual: priority sırasında stokta olan en üstteki", () => {
    expect(resolvePriceSource([c, b, a], "manual")?.feedProductId).toBe("a"); // a priority 0, stok var
  });
  it("hiç stok yoksa null döner", () => {
    expect(resolvePriceSource([src({ stock: 0 })], "cheapest")).toBeNull();
  });
  it("tek kaynakta o kaynağı döner (mevcut davranış korunur)", () => {
    expect(resolvePriceSource([a], "primary")?.feedProductId).toBe("a");
  });
});

describe("resolveStock", () => {
  const a = src({ feedProductId: "a", stock: 5 });
  const b = src({ feedProductId: "b", stock: 3 });
  it("sum: tüm stokları toplar", () => { expect(resolveStock([a, b], "sum", a)).toBe(8); });
  it("price_source: yalnız fiyat kaynağının stoğu", () => { expect(resolveStock([a, b], "price_source", b)).toBe(3); });
  it("max: en yüksek tekil stok", () => { expect(resolveStock([a, b], "max", a)).toBe(5); });
  it("fiyat kaynağı yoksa price_source 0 döner", () => { expect(resolveStock([a, b], "price_source", null)).toBe(0); });
});
```

- [ ] **Step 2: Testi çalıştır, başarısız olduğunu gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/msc/activeSource.test.ts`
Expected: FAIL ("Cannot find module './activeSource'").

- [ ] **Step 3: Çözücüyü yaz**

`apps/web/src/lib/msc/activeSource.ts`:

```typescript
// Çoklu tedarikçi kaynağından fiyat/stok stratejisine göre "aktif kaynak" seçer. SAF (DB import etmez).
import { applyDiscounts } from "./pricing";

export type PriceStrategy = "cheapest" | "primary" | "manual";
export type StockStrategy = "sum" | "price_source" | "max";

export interface Source {
  feedProductId: string;
  listPrice: number;      // kaynak para biriminde ham liste fiyatı
  costCurrency: string;
  fxRate: number;         // 1 birim kaynak para = ? TRY
  discounts: number[];    // kademeli iskontolar
  stock: number;
  isPrimary: boolean;
  priority: number;
}

/** Kaynağın TRY net maliyeti (iskonto sonrası × kur). Fiyat karşılaştırması bunun üzerinden. */
export function netCostTRY(s: Source): number {
  return applyDiscounts(s.listPrice || 0, s.discounts) * (s.fxRate || 1);
}

const inStock = (s: Source) => (s.stock ?? 0) > 0;

/** Stratejiye göre fiyatın alınacağı kaynağı seçer. Stokta kaynak yoksa null. */
export function resolvePriceSource(sources: Source[], strategy: PriceStrategy): Source | null {
  const available = sources.filter(inStock);
  if (available.length === 0) return null;
  if (strategy === "cheapest") {
    return available.reduce((best, s) => (netCostTRY(s) < netCostTRY(best) ? s : best));
  }
  if (strategy === "primary") {
    const primary = available.find((s) => s.isPrimary);
    if (primary) return primary;
    return [...available].sort((a, b) => a.priority - b.priority)[0];
  }
  // manual
  return [...available].sort((a, b) => a.priority - b.priority)[0];
}

/** Stratejiye göre siteye gidecek toplam stok. */
export function resolveStock(sources: Source[], strategy: StockStrategy, priceSource: Source | null): number {
  if (strategy === "sum") return sources.reduce((t, s) => t + (s.stock ?? 0), 0);
  if (strategy === "max") return sources.reduce((m, s) => Math.max(m, s.stock ?? 0), 0);
  return priceSource ? (priceSource.stock ?? 0) : 0; // price_source
}
```

- [ ] **Step 4: Testleri çalıştır, geçtiğini gör**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/msc/activeSource.test.ts`
Expected: PASS (tüm testler yeşil).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/msc/activeSource.ts apps/web/src/lib/msc/activeSource.test.ts
git commit -m "feat(msc): saf aktif-kaynak çözücü (fiyat kaynağı + stok stratejisi) + testler"
```

---

## Task 4: DB modülü — `msc-sources`

**Files:**
- Create: `packages/db/src/msc-sources.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Modülü yaz**

`packages/db/src/msc-sources.ts`:

```typescript
import { and, eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface MscSourceRow {
  id: string; feedProductId: string; feedId: string | null; supplierId: string | null;
  isPrimary: boolean; priority: number;
  supplierName: string | null; feedName: string | null;
  productName: string | null; gtin: string | null;
  listPrice: string | null; currency: string | null; priceConverted: string | null; stock: number;
  discount1: string | null; discount2: string | null; discount3: string | null; discount4: string | null; discount5: string | null;
  discountsEnabled: boolean;
}

/** Bir MSC'nin tüm tedarikçi kaynakları + canlı feed ürünü fiyat/stok/iskonto verisiyle. */
export async function listMscSources(tenantId: string, mscId: string): Promise<MscSourceRow[]> {
  return withTenant(tenantId, async (tx) => {
    const s = schema.mscSources, fp = schema.feedProducts, sup = schema.suppliers, sf = schema.supplierFeeds;
    const rows = await tx
      .select({
        id: s.id, feedProductId: s.feedProductId, feedId: s.feedId, supplierId: s.supplierId,
        isPrimary: s.isPrimary, priority: s.priority,
        supplierName: sup.name, feedName: sf.name,
        productName: fp.name, gtin: fp.gtin,
        listPrice: fp.price, currency: fp.currency, priceConverted: fp.priceConverted, stock: fp.stock,
        discount1: fp.discount1, discount2: fp.discount2, discount3: fp.discount3, discount4: fp.discount4, discount5: fp.discount5,
        discountsEnabled: sf.discountsEnabled,
      })
      .from(s)
      .innerJoin(fp, eq(fp.id, s.feedProductId))
      .leftJoin(sup, eq(sup.id, s.supplierId))
      .leftJoin(sf, eq(sf.id, s.feedId))
      .where(eq(s.mscId, mscId))
      .orderBy(s.priority);
    return rows as MscSourceRow[];
  });
}

/** Bir feed ürününü MSC'ye kaynak olarak ekler. */
export async function addMscSource(tenantId: string, input: { mscId: string; feedProductId: string; feedId?: string | null; supplierId?: string | null; isPrimary?: boolean; priority?: number }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.insert(schema.mscSources).values({
      tenantId, mscId: input.mscId, feedProductId: input.feedProductId,
      feedId: input.feedId ?? null, supplierId: input.supplierId ?? null,
      isPrimary: input.isPrimary ?? false, priority: input.priority ?? 0,
    }).onConflictDoNothing().returning({ id: schema.mscSources.id });
    return { id: row?.id ?? "" };
  });
}

/** Kaynağı MSC'den çıkarır (primary çıkarılamaz — önce başkası primary yapılmalı). */
export async function removeMscSource(tenantId: string, mscId: string, sourceId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.delete(schema.mscSources).where(and(eq(schema.mscSources.id, sourceId), eq(schema.mscSources.mscId, mscId), eq(schema.mscSources.isPrimary, false)));
  });
}

/** Bir kaynağı primary yapar (diğerlerinin primary'sini kaldırır). */
export async function setPrimarySource(tenantId: string, mscId: string, sourceId: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.mscSources).set({ isPrimary: false }).where(eq(schema.mscSources.mscId, mscId));
    await tx.update(schema.mscSources).set({ isPrimary: true }).where(and(eq(schema.mscSources.id, sourceId), eq(schema.mscSources.mscId, mscId)));
  });
}

/** Kaynakların önceliğini toplu günceller. */
export async function setSourcePriorities(tenantId: string, mscId: string, order: { id: string; priority: number }[]): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    for (const o of order) {
      await tx.update(schema.mscSources).set({ priority: o.priority }).where(and(eq(schema.mscSources.id, o.id), eq(schema.mscSources.mscId, mscId)));
    }
  });
}

/** MSC'nin fiyat/stok stratejisini günceller. */
export async function setMscStrategies(tenantId: string, mscId: string, priceStrategy: "cheapest" | "primary" | "manual", stockStrategy: "sum" | "price_source" | "max"): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.masterStockCards).set({ priceStrategy, stockStrategy, updatedAt: new Date() }).where(eq(schema.masterStockCards.id, mscId));
  });
}
```

- [ ] **Step 2: Barrel export**

`packages/db/src/index.ts` — `product-analyses` export bloğunun altına ekle:

```typescript
export { listMscSources, addMscSource, removeMscSource, setPrimarySource, setSourcePriorities, setMscStrategies } from "./msc-sources";
export type { MscSourceRow } from "./msc-sources";
```

- [ ] **Step 3: Typecheck + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -iE "msc-sources|index.ts" | head`
Expected: çıktı yok.

```bash
git add packages/db
git commit -m "feat(db): msc-sources modülü (kaynak listeleme/ekle/çıkar/primary/öncelik/strateji)"
```

---

## Task 5: `publishCore` — aktif kaynaktan fiyat/stok

**Files:**
- Modify: `apps/web/src/lib/msc/publishCore.ts`

Amaç: Tek kaynakta bugünkü davranış birebir korunur; çoklu kaynakta aktif kaynak kullanılır. `mscPricingOf` ve `channelStock` MSC'nin kaynaklarını dikkate alacak şekilde genişletilir. Kaynaklar server tarafından okunup fonksiyonlara geçilir (SAF kalsın diye DB'yi burada import etmeyiz).

- [ ] **Step 1: Kaynak-farkında yardımcıları ekle**

`apps/web/src/lib/msc/publishCore.ts` — `import { applyPricingRules, type PrRule } from "./pricingRules";` satırının altına ekle:

```typescript
import { resolvePriceSource, resolveStock, type Source, type PriceStrategy, type StockStrategy } from "./activeSource";
import type { MscSourceRow } from "@velocity/db";

/** MscSourceRow (DB) → saf Source. Feed'in "İskonto Kullan" ayarı kapalıysa iskontolar yok sayılır. */
export function toSource(r: MscSourceRow): Source {
  const listPrice = parseFloat(r.listPrice ?? "") || 0;
  const conv = parseFloat(r.priceConverted ?? "") || 0;
  const fx = r.currency && r.currency !== "TRY" && listPrice > 0 && conv > 0 ? conv / listPrice : 1;
  const discounts = r.discountsEnabled
    ? [r.discount1, r.discount2, r.discount3, r.discount4, r.discount5].map((d) => parseFloat(d ?? "") || 0)
    : [];
  return {
    feedProductId: r.feedProductId, listPrice, costCurrency: r.currency ?? "TRY", fxRate: fx,
    discounts, stock: r.stock ?? 0, isPrimary: r.isPrimary, priority: r.priority,
  };
}
```

- [ ] **Step 2: `mscPricingOf`'u aktif kaynak override alacak şekilde genişlet**

Aynı dosyada mevcut `mscPricingOf` fonksiyonunu şu imzayla değiştir (MSC ham alanları varsayılan; aktif kaynak verilirse fiyat-girdileri ondan gelir):

```typescript
/** MSC'nin baz fiyatlandırması. `src` verilirse liste fiyatı/kur/iskonto o kaynaktan alınır (marj/KDV MSC'den). */
export function mscPricingOf(msc: MscRow, src?: Source | null) {
  const listPrice = src ? src.listPrice : (parseFloat(msc.listPrice ?? "") || 0);
  const fxRate = src ? src.fxRate : (parseFloat(msc.fxRate ?? "1") || 1);
  const discounts = src ? src.discounts : [msc.discount1, msc.discount2, msc.discount3, msc.discount4, msc.discount5].map((d) => parseFloat(d ?? "") || 0);
  return computeMscPricing({
    listPrice, fxRate, discounts,
    supplierMargin: parseFloat(msc.supplierMargin ?? "") || 0, marginValue: parseFloat(msc.marginValue ?? "") || 0,
    marginType: msc.marginType as MarginType, vatRate: parseFloat(msc.vatRate ?? "") || 0, extraShipping: parseFloat(msc.extraShipping ?? "") || 0,
  });
}
```

- [ ] **Step 3: Kaynak-farkında fiyat/stok sarmalayıcıları ekle**

Aynı dosyada `channelExVatPrice` ve `channelStock` tanımlarının altına ekle:

```typescript
/** Aktif kaynağı çözer (kaynak yoksa null döner → MSC ham alanları kullanılır). */
export function activeSourceOf(msc: MscRow, sources: Source[]): Source | null {
  if (sources.length === 0) return null;
  return resolvePriceSource(sources, (msc.priceStrategy as PriceStrategy) ?? "primary");
}

/** Kaynak-farkında KDV-hariç kanal fiyatı: aktif kaynak + fiyat kuralları. */
export function channelExVatPriceSrc(msc: MscRow, rules: PrRule[], channelId: string, src: Source | null): number {
  return applyPricingRules(mscPricingOf(msc, src).saleExVatTRY, prCtx(msc), rules, channelId).finalExVat;
}

/** Kaynak-farkında siteye giden stok (+ manuel). Kaynak yoksa MSC.stock. */
export function channelStockSrc(msc: MscRow, sources: Source[], src: Source | null, manualStock: number | null | undefined): number {
  const base = sources.length === 0 ? (msc.stock ?? 0) : resolveStock(sources, (msc.stockStrategy as StockStrategy) ?? "price_source", src);
  return base + (manualStock || 0);
}
```

- [ ] **Step 4: `syncPublishedPricesFor`'u kaynaklarla besle**

Aynı dosyadaki `syncPublishedPricesFor` içinde, `const msc = await getMasterStockCard(...)` satırından sonra ekle:

```typescript
  const sources = (await listMscSources(tid, mscId)).map(toSource);
  const activeSrc = activeSourceOf(msc, sources);
```

Aynı fonksiyonda import satırına `listMscSources` ekle (dosyanın en üstündeki `@velocity/db` import'una).

SmartStore dalında `const priceExOrInc = smartExVatPrice(msc, rules, pub.channelId);` satırını şununla değiştir:
```typescript
      const priceExOrInc = channelExVatPriceSrc(msc, rules, pub.channelId, activeSrc) + (parseFloat(msc.extraShipping ?? "") || 0);
```
ve `if (wantStock) body.StockQuantity = channelStock(msc, pub.manualStock);` satırını:
```typescript
      if (wantStock) body.StockQuantity = channelStockSrc(msc, sources, activeSrc, pub.manualStock);
```

Woo dalında `const regular = channelExVatPrice(msc, rules, pub.channelId);` satırını:
```typescript
    const regular = channelExVatPriceSrc(msc, rules, pub.channelId, activeSrc);
```
ve `if (wantStock) { body.manage_stock = true; body.stock_quantity = channelStock(msc, pub.manualStock); }` satırını:
```typescript
    if (wantStock) { body.manage_stock = true; body.stock_quantity = channelStockSrc(msc, sources, activeSrc, pub.manualStock); }
```

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "publishCore|activeSource" | head`
Expected: çıktı yok.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/msc/publishCore.ts
git commit -m "feat(msc): publishCore fiyat/stok hesabını aktif kaynaktan besle (tek kaynakta davranış korunur)"
```

Not: `publishActions.ts` ilk yayın yolunun da (publishToChannel/publishSmart) aktif kaynağı kullanması Task 9 sonrası ayrı bir adımda bağlanır; bu task senkron yolunu kaynak-farkında yapar. İlk yayında da kullanmak için `publishToChannel` içinde `const sources=(await listMscSources(tid,mscId)).map(toSource); const activeSrc=activeSourceOf(msc,sources);` ekleyip `channelExVatPrice`→`channelExVatPriceSrc`, `channelStock`→`channelStockSrc` ve `smartFinalPrice`'a `activeSrc` geçir.

---

## Task 6: Eşleştirme motoru — `matching`

**Files:**
- Create: `packages/db/src/matching.ts`
- Modify: `packages/db/src/index.ts`

Yalnız YAYINLANAN MSC'ler için aday üretir. Bir feed ürünü zaten herhangi bir MSC'ye kaynaksa aday olmaz. `pg_trgm` `similarity()` fonksiyonu kullanılır; blocking: aynı marka (ilower eşit) VE farklı feed.

- [ ] **Step 1: Modülü yaz**

`packages/db/src/matching.ts`:

```typescript
import { sql } from "drizzle-orm";
import { withTenant } from "./client";

const THRESHOLD = 0.45; // trigram benzerlik eşiği

/** Yayınlanan MSC'ler için barkod + trigram aday çiftleri üretir ve merge_suggestions'a yazar (pending). */
export async function scanMergeCandidates(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    // 1) Barkod eşleşmesi: MSC.barcode = feed_product.gtin, aday henüz kaynak değil, farklı feed.
    // 2) Trigram: aynı markada ad benzerliği >= eşik.
    // Yalnız en az bir yayında (woo_product_id dolu) publication'ı olan MSC'ler hedeflenir.
    const res = await tx.execute(sql`
      WITH published AS (
        SELECT DISTINCT m.id, m.barcode, m.brand, m.name, m.feed_id
        FROM master_stock_cards m
        JOIN msc_publications p ON p.msc_id = m.id AND p.woo_product_id IS NOT NULL
      ),
      cand AS (
        SELECT pm.id AS msc_id, fp.id AS cand_fp, 'barcode'::merge_suggestion_method AS method, 1.0::numeric AS score
        FROM published pm
        JOIN feed_products fp ON fp.gtin IS NOT NULL AND fp.gtin = pm.barcode AND fp.removed_at IS NULL
        WHERE pm.barcode IS NOT NULL AND length(pm.barcode) > 3
        UNION
        SELECT pm.id, fp.id, 'trigram'::merge_suggestion_method, round(similarity(lower(pm.name), lower(fp.name))::numeric, 3)
        FROM published pm
        JOIN feed_products fp
          ON fp.removed_at IS NULL
         AND lower(coalesce(fp.brand,'')) = lower(coalesce(pm.brand,''))
         AND pm.brand IS NOT NULL AND pm.brand <> ''
         AND similarity(lower(pm.name), lower(fp.name)) >= ${THRESHOLD}
      )
      INSERT INTO merge_suggestions (tenant_id, msc_id, candidate_feed_product_id, method, score, status)
      SELECT ${tenantId}::uuid, c.msc_id, c.cand_fp, c.method, c.score, 'pending'
      FROM cand c
      -- Aday zaten herhangi bir MSC'nin kaynağıysa atla (kendi kaynağı dahil).
      WHERE NOT EXISTS (SELECT 1 FROM msc_sources s WHERE s.feed_product_id = c.cand_fp)
      ON CONFLICT (msc_id, candidate_feed_product_id) DO NOTHING
    `);
    return (res as unknown as { rowCount?: number }).rowCount ?? 0;
  });
}
```

- [ ] **Step 2: Barrel export**

`packages/db/src/index.ts` — msc-sources export'unun altına:
```typescript
export { scanMergeCandidates } from "./matching";
```

- [ ] **Step 3: Typecheck + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -iE "matching|index.ts" | head`
Expected: çıktı yok.

```bash
git add packages/db
git commit -m "feat(db): barkod + pg_trgm eşleştirme motoru (yayınlanan MSC'ler için aday tarama)"
```

---

## Task 7: DB modülü — `merge-suggestions` (listeleme + birleştirme)

**Files:**
- Create: `packages/db/src/merge-suggestions.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Modülü yaz**

`packages/db/src/merge-suggestions.ts`:

```typescript
import { and, eq, sql, desc } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export interface MergeSuggestionRow {
  id: string; mscId: string; candidateFeedProductId: string; method: "barcode" | "trigram"; score: string; status: string;
  mscName: string; mscBarcode: string | null;
  candName: string | null; candGtin: string | null; candSupplier: string | null; candFeed: string | null;
  candPrice: string | null; candStock: number;
}

/** Bekleyen birleştirme önerileri (her iki taraftan bilgiyle). */
export async function listPendingMergeSuggestions(tenantId: string): Promise<MergeSuggestionRow[]> {
  return withTenant(tenantId, async (tx) => {
    const ms = schema.mergeSuggestions, m = schema.masterStockCards, fp = schema.feedProducts, sup = schema.suppliers, sf = schema.supplierFeeds;
    const rows = await tx
      .select({
        id: ms.id, mscId: ms.mscId, candidateFeedProductId: ms.candidateFeedProductId, method: ms.method, score: ms.score, status: ms.status,
        mscName: m.name, mscBarcode: m.barcode,
        candName: fp.name, candGtin: fp.gtin, candSupplier: sup.name, candFeed: sf.name, candPrice: fp.price, candStock: fp.stock,
      })
      .from(ms)
      .innerJoin(m, eq(m.id, ms.mscId))
      .innerJoin(fp, eq(fp.id, ms.candidateFeedProductId))
      .leftJoin(sf, eq(sf.id, fp.feedId))
      .leftJoin(sup, eq(sup.id, fp.supplierId))
      .where(and(eq(ms.tenantId, tenantId), eq(ms.status, "pending")))
      .orderBy(desc(ms.score), desc(ms.createdAt));
    return rows as MergeSuggestionRow[];
  });
}

/** Bekleyen öneri sayısı (nav rozeti için). */
export async function pendingMergeCount(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const [{ v }] = await tx.select({ v: sql<number>`count(*)::int` }).from(schema.mergeSuggestions)
      .where(and(eq(schema.mergeSuggestions.tenantId, tenantId), eq(schema.mergeSuggestions.status, "pending")));
    return v;
  });
}

/** Öneriyi reddeder. */
export async function rejectMergeSuggestion(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    await tx.update(schema.mergeSuggestions).set({ status: "rejected", updatedAt: new Date() })
      .where(and(eq(schema.mergeSuggestions.id, id), eq(schema.mergeSuggestions.tenantId, tenantId)));
  });
}

/** Öneriyi kabul eder: aday feed ürününü hedef MSC'ye kaynak ekler, adayın MSC'sini (varsa) kapatır. */
export async function acceptMergeSuggestion(tenantId: string, id: string): Promise<{ ok: boolean; error?: string }> {
  return withTenant(tenantId, async (tx) => {
    const [sug] = await tx.select().from(schema.mergeSuggestions)
      .where(and(eq(schema.mergeSuggestions.id, id), eq(schema.mergeSuggestions.tenantId, tenantId))).limit(1);
    if (!sug || sug.status !== "pending") return { ok: false, error: "Öneri bulunamadı veya işlenmiş." };
    // Aday feed ürünü hakkında feed/supplier bilgisi.
    const [fp] = await tx.select({ feedId: schema.feedProducts.feedId, supplierId: schema.feedProducts.supplierId })
      .from(schema.feedProducts).where(eq(schema.feedProducts.id, sug.candidateFeedProductId)).limit(1);
    // Adayın kendi MSC'si varsa: o MSC'nin yayınları hedefe devredilmez (basit v1: adayın MSC'sini pasifleştir).
    const [ownMsc] = await tx.select({ id: schema.masterStockCards.id })
      .from(schema.masterStockCards).where(eq(schema.masterStockCards.sourceFeedProductId, sug.candidateFeedProductId)).limit(1);
    // Kaynak ekle.
    await tx.insert(schema.mscSources).values({
      tenantId, mscId: sug.mscId, feedProductId: sug.candidateFeedProductId,
      feedId: fp?.feedId ?? null, supplierId: fp?.supplierId ?? null, isPrimary: false,
      priority: 100,
    }).onConflictDoNothing();
    // Adayın kendi MSC'si varsa published=false yap (artık ayrı satılmaz; kaynağı ana MSC'de).
    if (ownMsc && ownMsc.id !== sug.mscId) {
      await tx.update(schema.masterStockCards).set({ published: false, updatedAt: new Date() }).where(eq(schema.masterStockCards.id, ownMsc.id));
    }
    await tx.update(schema.mergeSuggestions).set({ status: "merged", updatedAt: new Date() }).where(eq(schema.mergeSuggestions.id, id));
    return { ok: true };
  });
}
```

- [ ] **Step 2: Barrel export**

`packages/db/src/index.ts` — matching export'unun altına:
```typescript
export { listPendingMergeSuggestions, pendingMergeCount, rejectMergeSuggestion, acceptMergeSuggestion } from "./merge-suggestions";
export type { MergeSuggestionRow } from "./merge-suggestions";
```

- [ ] **Step 3: Typecheck + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -iE "merge-suggestions|index.ts" | head`
Expected: çıktı yok.

```bash
git add packages/db
git commit -m "feat(db): merge-suggestions modülü (listele/reddet/kabul=kaynak ekle)"
```

---

## Task 8: Worker — feed sonrası eşleştirme taraması

**Files:**
- Modify: `apps/web/src/lib/feeds/runEngine.ts`

- [ ] **Step 1: Import + çağrı ekle**

`apps/web/src/lib/feeds/runEngine.ts` — `@velocity/db` import listesine `scanMergeCandidates` ekle.

`runFeedPipeline` içinde, canlı senkron (`syncManyPublished`) bloğundan SONRA, `finishFeedRun` çağrısından ÖNCE ekle:

```typescript
    // Birleştirme adayları: yayınlanan ürünlere yeni tedarikçi kaynağı önerileri (barkod + trigram).
    try {
      const found = await scanMergeCandidates(tid);
      if (found > 0) await notify("info", `${found} birleştirme önerisi — ${feed.name}`, `Yayınlanan ürünlerinize eklenebilecek ${found} olası tedarikçi kaynağı bulundu. Fiyat Kuralları → Birleştirme Önerileri.`);
    } catch { /* öneri taraması best-effort */ }
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "runEngine" | head`
Expected: çıktı yok.

- [ ] **Step 3: Commit + worker restart**

```bash
git add apps/web/src/lib/feeds/runEngine.ts
git commit -m "feat(feeds): feed sonrası birleştirme adayı taraması + bildirim"
docker compose restart worker
```
Expected: worker logunda `[feed-worker] dinliyor` (import hatası yok).

---

## Task 9: MSC detay — "Tedarikçi Kaynakları" tabı

**Files:**
- Create: `apps/web/src/app/(with-layout)/msc/[id]/sourceActions.ts`
- Create: `apps/web/src/app/(with-layout)/msc/[id]/SourcesTab.tsx`
- Modify: `apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx`

- [ ] **Step 1: Server action'ları yaz**

`apps/web/src/app/(with-layout)/msc/[id]/sourceActions.ts`:

```typescript
"use server";
import { listMscSources, removeMscSource, setPrimarySource, setMscStrategies, type MscSourceRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function getMscSources(mscId: string): Promise<MscSourceRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listMscSources(tid, mscId);
}
export async function removeSource(mscId: string, sourceId: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await removeMscSource(tid, mscId, sourceId);
  return { ok: true };
}
export async function makePrimarySource(mscId: string, sourceId: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await setPrimarySource(tid, mscId, sourceId);
  return { ok: true };
}
export async function saveStrategies(mscId: string, priceStrategy: "cheapest" | "primary" | "manual", stockStrategy: "sum" | "price_source" | "max"): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await setMscStrategies(tid, mscId, priceStrategy, stockStrategy);
  return { ok: true };
}
```

- [ ] **Step 2: Tab bileşenini yaz**

`apps/web/src/app/(with-layout)/msc/[id]/SourcesTab.tsx`:

```typescript
"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Star, Trash2 } from "lucide-react";
import type { MscSourceRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { getMscSources, removeSource, makePrimarySource, saveStrategies } from "./sourceActions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";
const PRICE_OPTS = [
  { v: "cheapest", l: "En ucuz maliyetli kaynak" }, { v: "primary", l: "Birincil tedarikçi" }, { v: "manual", l: "Manuel öncelik" },
] as const;
const STOCK_OPTS = [
  { v: "sum", l: "Tüm kaynakların toplamı" }, { v: "price_source", l: "Sadece fiyat kaynağının stoğu" }, { v: "max", l: "En yüksek tekil stok" },
] as const;

export function SourcesTab({ mscId, priceStrategy, stockStrategy }: { mscId: string; priceStrategy: string; stockStrategy: string }) {
  const [rows, setRows] = React.useState<MscSourceRow[] | null>(null);
  const [ps, setPs] = React.useState(priceStrategy);
  const [ss, setSs] = React.useState(stockStrategy);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => { setRows(await getMscSources(mscId)); }, [mscId]);
  React.useEffect(() => { load(); }, [load]);

  const onStrategy = async (nextPs: string, nextSs: string) => {
    setPs(nextPs); setSs(nextSs); setBusy(true);
    const r = await saveStrategies(mscId, nextPs as "cheapest", nextSs as "sum");
    setBusy(false);
    if (r.ok) toast.success("Strateji kaydedildi."); else toast.error("Kaydedilemedi.");
  };

  if (rows === null) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Fiyat Stratejisi</Label>
          <select className={sel} value={ps} disabled={busy} onChange={(e) => onStrategy(e.target.value, ss)}>
            {PRICE_OPTS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label>Stok Stratejisi</Label>
          <select className={sel} value={ss} disabled={busy} onChange={(e) => onStrategy(ps, e.target.value)}>
            {STOCK_OPTS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
        </div>
      </div>

      <div className="divide-y rounded-lg border">
        {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Bu ürünün tek kaynağı var. Birleştirme Önerileri&apos;nden tedarikçi kaynağı ekleyebilirsiniz.</p>}
        {rows.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-3 p-3 text-sm">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium">{s.supplierName ?? s.feedName ?? "Tedarikçi"}</span>
                {s.isPrimary && <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-700 dark:text-amber-400"><Star className="size-3" /> Birincil</span>}
              </div>
              <p className="truncate text-xs text-muted-foreground">{s.productName} · {s.currency} {s.listPrice} · stok {s.stock}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {!s.isPrimary && <Button size="sm" variant="ghost" onClick={async () => { await makePrimarySource(mscId, s.id); load(); }}><Star className="size-4" /> Birincil yap</Button>}
              {!s.isPrimary && <Button size="sm" variant="ghost" onClick={async () => { await removeSource(mscId, s.id); load(); }}><Trash2 className="size-4" /></Button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: MscEditForm'a tab ekle**

`apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx`:
- Import ekle: `import { SourcesTab } from "./SourcesTab";`
- `MscRow` import zaten var; `msc.priceStrategy`/`msc.stockStrategy` kullanılacak.
- TabsList içinde `<TabsTrigger value="analiz">Ürün Analizi</TabsTrigger>` satırının altına ekle:
```tsx
            <TabsTrigger value="kaynaklar">Tedarikçi Kaynakları</TabsTrigger>
```
- `analiz` TabsContent'inin altına ekle:
```tsx
          <TabsContent value="kaynaklar" className="pt-4">
            <SourcesTab mscId={msc.id} priceStrategy={msc.priceStrategy} stockStrategy={msc.stockStrategy} />
          </TabsContent>
```
- Save butonu gizleme koşuluna `kaynaklar`'ı ekle (strateji anında kaydediliyor): `tab !== "analiz" && tab !== "kaynaklar" && !(...)`.

- [ ] **Step 4: Typecheck + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "SourcesTab|sourceActions|MscEditForm" | grep -viE "foreign|ChannelType|DataGrid" | head`
Expected: çıktı yok.

```bash
git add "apps/web/src/app/(with-layout)/msc/[id]/SourcesTab.tsx" "apps/web/src/app/(with-layout)/msc/[id]/sourceActions.ts" "apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx"
git commit -m "feat(msc): Tedarikçi Kaynakları tabı (kaynak listesi, primary, fiyat/stok stratejisi)"
```

---

## Task 10: Birleştirme Önerileri sayfası + nav

**Files:**
- Create: `apps/web/src/app/(with-layout)/pricing-rules/merge/actions.ts`
- Create: `apps/web/src/app/(with-layout)/pricing-rules/merge/MergeSuggestions.tsx`
- Create: `apps/web/src/app/(with-layout)/pricing-rules/merge/page.tsx`
- Modify: `apps/web/src/components/layout/nav-data.ts`

- [ ] **Step 1: Server action'ları yaz**

`apps/web/src/app/(with-layout)/pricing-rules/merge/actions.ts`:

```typescript
"use server";
import { listPendingMergeSuggestions, acceptMergeSuggestion, rejectMergeSuggestion, type MergeSuggestionRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function getMergeSuggestions(): Promise<MergeSuggestionRow[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listPendingMergeSuggestions(tid);
}
export async function acceptMerge(id: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  return acceptMergeSuggestion(tid, id);
}
export async function rejectMerge(id: string): Promise<{ ok: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false };
  await rejectMergeSuggestion(tid, id);
  return { ok: true };
}
```

- [ ] **Step 2: İstemci bileşenini yaz**

`apps/web/src/app/(with-layout)/pricing-rules/merge/MergeSuggestions.tsx`:

```typescript
"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Check, X } from "lucide-react";
import type { MergeSuggestionRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getMergeSuggestions, acceptMerge, rejectMerge } from "./actions";

export function MergeSuggestions() {
  const [rows, setRows] = React.useState<MergeSuggestionRow[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => { setRows(await getMergeSuggestions()); }, []);
  React.useEffect(() => { load(); }, [load]);

  const act = async (id: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => {
    setBusy(id);
    const r = await fn();
    setBusy(null);
    if (r.ok) { toast.success(ok); setRows((p) => (p ?? []).filter((x) => x.id !== id)); }
    else toast.error(r.error ?? "İşlem başarısız");
  };

  if (rows === null) return <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (rows.length === 0) return <p className="rounded-lg border border-dashed py-16 text-center text-sm text-muted-foreground">Bekleyen birleştirme önerisi yok.</p>;

  return (
    <div className="space-y-3">
      {rows.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">{s.mscName}</span>
              <span className="text-muted-foreground">←</span>
              <span>{s.candName}</span>
              <Badge variant={s.method === "barcode" ? "success" : "secondary"}>{s.method === "barcode" ? "Barkod" : `Benzerlik %${Math.round(parseFloat(s.score) * 100)}`}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Aday: {s.candSupplier ?? s.candFeed ?? "—"} · {s.candPrice ?? "—"} · stok {s.candStock}{s.candGtin ? ` · GTIN ${s.candGtin}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" disabled={busy === s.id} onClick={() => act(s.id, () => acceptMerge(s.id), "Kaynak eklendi (birleştirildi).")}>
              {busy === s.id ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Birleştir
            </Button>
            <Button size="sm" variant="outline" disabled={busy === s.id} onClick={() => act(s.id, () => rejectMerge(s.id).then((r) => ({ ok: r.ok })), "Reddedildi.")}>
              <X className="size-4" /> Reddet
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Sayfayı yaz**

`apps/web/src/app/(with-layout)/pricing-rules/merge/page.tsx`:

```typescript
import { PageHeader } from "@/components/common/PageHeader";
import { MergeSuggestions } from "./MergeSuggestions";

export const dynamic = "force-dynamic";

export default function MergePage() {
  return (
    <div>
      <PageHeader title="Birleştirme Önerileri" parent="Fiyat Kuralları" parentHref="/pricing-rules" />
      <p className="mb-4 text-sm text-muted-foreground">Yayınlanan ürünlerinize eklenebilecek olası tedarikçi kaynakları (aynı ürün). Onayladığınızda kaynak, ürünün Tedarikçi Kaynakları&apos;na eklenir.</p>
      <MergeSuggestions />
    </div>
  );
}
```

Not: `PageHeader` bileşen adı/props'u mevcut sayfalarla (`channels/orders/page.tsx`) aynıdır; farklıysa o dosyadaki importu kopyala.

- [ ] **Step 4: Nav girişi ekle**

`apps/web/src/components/layout/nav-data.ts` — "Fiyat Kuralları" satırının altına ekle:
```typescript
      { label: "Birleştirme Önerileri", href: "/pricing-rules/merge", icon: SlidersHorizontal },
```

- [ ] **Step 5: Typecheck + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "pricing-rules/merge|nav-data" | head`
Expected: çıktı yok.

```bash
git add "apps/web/src/app/(with-layout)/pricing-rules/merge" apps/web/src/components/layout/nav-data.ts
git commit -m "feat(merge): Birleştirme Önerileri sayfası (Fiyat Kuralları altında) + nav"
```

---

## Task 11: Uçtan uca doğrulama + göç notu

**Files:** yok (doğrulama)

- [ ] **Step 1: Mevcut MSC'ler için primary kaynak göçü**

Var olan MSC'lerin `source_feed_product_id`'si `msc_sources`'a primary olarak taşınmalı ki çok-kaynak yolu tek-kaynakta da tutarlı çalışsın. Tek seferlik SQL:

Run:
```bash
psql "postgres://velocity:velocity@localhost:5433/velocity" -c "
INSERT INTO msc_sources (tenant_id, msc_id, feed_product_id, feed_id, supplier_id, is_primary, priority)
SELECT m.tenant_id, m.id, m.source_feed_product_id, m.feed_id, m.supplier_id, true, 0
FROM master_stock_cards m
WHERE m.source_feed_product_id IS NOT NULL
ON CONFLICT (feed_product_id) DO NOTHING;"
```
Expected: `INSERT 0 N` (N = kaynaklı MSC sayısı).

- [ ] **Step 2: Tam typecheck (regresyon)**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"`
Not: mevcut bilinen (bu plan öncesi) hataları hariç tut — dokunulan dosyalarda yeni hata olmamalı.

- [ ] **Step 3: Manuel duman testi (dev)**

- Bir yayınlanan ürünün detayında "Tedarikçi Kaynakları" tabı açılıyor, strateji seçilebiliyor.
- Barkodu aynı iki feed ürünü olan bir senaryoda feed çalıştırılınca "Birleştirme Önerileri"nde aday çıkıyor; "Birleştir" → kaynak ekleniyor.
- Fiyat stratejisi "en ucuz" seçilip senkron tetiklenince en ucuz kaynağın fiyatı sitelere gidiyor.

- [ ] **Step 4: Hafıza notu**

`msc-master-stock-cards` hafıza dosyasına çoklu-kaynak + birleştirme özetini ekle (yeni tablolar, activeSource çözücü, Birleştirme Önerileri sayfası, v1 dışı: sipariş yönlendirme + embedding/LLM).

---

## Self-Review Sonuçları

**Spec kapsamı:**
- Eşleştirme (barkod + trigram, sıfır AI, yalnız yayınlanan) → Task 6. ✓
- Öneri + insan onayı → Task 7 + 10. ✓
- Veri modeli (msc_sources, merge_suggestions, strateji kolonları) → Task 2. ✓
- Fiyat/stok stratejisi bağımsız, ürün detayında → Task 3 (çözücü) + 5 (entegrasyon) + 9 (UI). ✓
- Birleştirme Önerileri sayfası Fiyat Kuralları altında → Task 10. ✓
- Ortak çekirdek aktif kaynaktan → Task 5. ✓
- Tek kaynakta davranış korunur → Task 3 testleri + Task 5 fallback + Task 11 göç. ✓
- v1 dışı (sipariş yönlendirme, embedding/LLM) → kapsam dışı, not düşüldü. ✓

**Tip tutarlılığı:** `Source`/`PriceStrategy`/`StockStrategy` (Task 3) → publishCore (Task 5) aynı; `MscSourceRow` (Task 4) → SourcesTab/publishCore aynı; `MergeSuggestionRow` (Task 7) → sayfa (Task 10) aynı. ✓

**Placeholder taraması:** Yok — her task tam kod içeriyor.
