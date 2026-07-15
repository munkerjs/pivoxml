# Pazarlama › Potansiyel Ürünler — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Havuz ürünlerini kategori bazlı fırsat konseptleri + ayarlanabilir satılabilirlik skoruyla sunan, hedef marj projeksiyonu gösteren ve seçili seti tek tıkla MSC yapıp WooCommerce kanalına yayınlayan "Pazarlama › Potansiyel Ürünler" ekranı.

**Architecture:** DB katmanı (`packages/db`): `tenant.settings.opportunityWeights` altında ayar (migration yok), skor SQL helper'ı + skorla sıralı ürün sayfası + kategori agregasyonu. Web katmanı (`apps/web`): `/marketing/opportunities` route'u, iki katmanlı client (kategori kartları → skorlu ürün grid'i), ağırlık paneli, "Mağaza Kur" modalı (mevcut `bulkConvertToMsc` + `bulkPublishManual` zincirlenir).

**Tech Stack:** Next.js 16 (App Router, server actions), Drizzle + Postgres (RLS `velocity_app`), TanStack Table (DataGrid), vitest + @testcontainers/postgresql (DB testleri), Tailwind + shadcn.

**Referans desenler (aynen izlenecek):**
- Kategori/ürün sorguları: `packages/db/src/feeds-products.ts` (`poolConds`, `listAllFeedProductsPage`, `getAllFeedProductFacets`)
- tenant.settings deseni: `packages/db/src/manual-sync.ts`
- Grid client: `apps/web/src/app/(with-layout)/feeds/products/PoolProductsGrid.tsx`
- Toplu işlemler: `apps/web/src/app/(with-layout)/feeds/products/mscActions.ts` (`bulkConvertToMsc`), `apps/web/src/app/(with-layout)/msc/actions.ts` (`bulkPublishManual`)
- Fiyat motoru (ürün satırı hassas kâr): `apps/web/src/lib/msc/pricing.ts` (`computeMscPricing`)
- Rapor sayfası iskeleti: `apps/web/src/app/(with-layout)/reports/new/page.tsx`
- DB test harness: `packages/db/test/feeds-products.test.ts` + `packages/db/test/helpers/pgContainer.ts`

---

## Dosya yapısı

**Yeni:**
- `packages/db/src/opportunities.ts` — ağırlık get/update, skor SQL helper, `getOpportunityCategories`, `listPotentialProductsPage`
- `packages/db/test/opportunities.test.ts` — DB testleri
- `apps/web/src/app/(with-layout)/marketing/opportunities/page.tsx` — server sayfa
- `apps/web/src/app/(with-layout)/marketing/opportunities/OpportunitiesClient.tsx` — iki katmanlı client
- `apps/web/src/app/(with-layout)/marketing/opportunities/ScoreWeightsPanel.tsx` — ağırlık paneli
- `apps/web/src/app/(with-layout)/marketing/opportunities/BuildStoreModal.tsx` — "Mağaza Kur" modalı
- `apps/web/src/app/(with-layout)/marketing/opportunities/actions.ts` — server actions

**Değişecek:**
- `packages/db/src/index.ts` — yeni export'lar
- `apps/web/src/app/(with-layout)/feeds/products/mscActions.ts` — `bulkConvertToMsc` hedef marj eklentisi
- `apps/web/src/components/layout/nav-data.ts` — Pazarlama grubu

---

## Task 1: Ağırlık tipleri + tenant.settings get/update (TDD)

**Files:**
- Create: `packages/db/src/opportunities.ts`
- Test: `packages/db/test/opportunities.test.ts`

- [ ] **Step 1: Failing test yaz** (`packages/db/test/opportunities.test.ts`)

```ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-opp", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Ted" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("weights default when unset, then persist a patch", async () => {
  const { getOpportunityWeights, updateOpportunityWeights, DEFAULT_OPPORTUNITY_WEIGHTS } = await import("../src/opportunities");
  const def = await getOpportunityWeights(tenantId);
  expect(def).toEqual(DEFAULT_OPPORTUNITY_WEIGHTS);
  expect(def.profit).toBe(35);

  const saved = await updateOpportunityWeights(tenantId, { profit: 30 });
  expect(saved.profit).toBe(30);
  expect(saved.dataQuality).toBe(25); // diğerleri korunur

  const reread = await getOpportunityWeights(tenantId);
  expect(reread.profit).toBe(30);
});
```

- [ ] **Step 2: Testi çalıştır, FAIL gör**

Run: `cd packages/db && DATABASE_URL= pnpm vitest run test/opportunities.test.ts`
Expected: FAIL — `Cannot find module '../src/opportunities'`

- [ ] **Step 3: `opportunities.ts` — tipler + get/update yaz**

```ts
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { withTenant } from "./client";

/** Satılabilirlik skoru ağırlıkları. Pozitifler hesaplama anında 100'e normalize edilir; cezalar sabit puan düşer. */
export interface OpportunityWeights {
  profit: number;
  dataQuality: number;
  stockStability: number;
  priceStability: number;
  penaltyNoVat: number;
  penaltyNoCategory: number;
  penaltyNoBarcode: number;
}

export const DEFAULT_OPPORTUNITY_WEIGHTS: OpportunityWeights = {
  profit: 35, dataQuality: 25, stockStability: 20, priceStability: 10,
  penaltyNoVat: 10, penaltyNoCategory: 10, penaltyNoBarcode: 5,
};

interface TenantSettingsShape { opportunityWeights?: Partial<OpportunityWeights>; [k: string]: unknown }

export async function getOpportunityWeights(tenantId: string): Promise<OpportunityWeights> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const w = ((row?.settings ?? {}) as TenantSettingsShape).opportunityWeights ?? {};
    return { ...DEFAULT_OPPORTUNITY_WEIGHTS, ...w };
  });
}

export async function updateOpportunityWeights(tenantId: string, patch: Partial<OpportunityWeights>): Promise<OpportunityWeights> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const cur = (row?.settings ?? {}) as TenantSettingsShape;
    const merged: OpportunityWeights = { ...DEFAULT_OPPORTUNITY_WEIGHTS, ...(cur.opportunityWeights ?? {}), ...patch };
    await tx.update(schema.tenants).set({ settings: { ...cur, opportunityWeights: merged }, updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
    return merged;
  });
}
```

> Not: `withTenant` ve `schema` import yollarını `packages/db/src/manual-sync.ts` ile birebir eşleştir (aynı `client`/`schema` modülleri).

- [ ] **Step 4: Testi çalıştır, PASS gör**

Run: `cd packages/db && pnpm vitest run test/opportunities.test.ts`
Expected: PASS (weights testi)

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/opportunities.ts packages/db/test/opportunities.test.ts
git commit -m "feat(db): opportunity weights get/update on tenant.settings"
```

---

## Task 2: Satılabilirlik skoru SQL helper + `listPotentialProductsPage` (TDD)

**Files:**
- Modify: `packages/db/src/opportunities.ts`
- Test: `packages/db/test/opportunities.test.ts`

**Skor formülü (0–100):** pozitif bileşenler 0..1 → ağırlıklı ortalama (ağırlıklar 100'e normalize) × 100 − cezalar; `GREATEST(0, LEAST(100, ...))`.
- `profit` (0..1): `LEAST(1, GREATEST(0, coalesce(price_converted,0) * marginPct/100 / 100.0))` — birim potansiyel kâr, 100₺ = tam puan (v1 sabiti).
- `dataQuality` (0..1): 5 boole ortalaması → görsel var, gtin, category, brand, description.
- `stockStability` (0..1): son 10 geçmiş okumasında `stock>0` oranı; geçmiş yoksa 0.5.
- `priceStability` (0..1): son 10 okumada `1 - LEAST(1, stddev_pop/avg)`; <2 okuma → 0.5.
- Cezalar: `vat` yok/0 → −penaltyNoVat · `category` boş → −penaltyNoCategory · `gtin` boş → −penaltyNoBarcode.

- [ ] **Step 1: Failing test ekle** (aynı dosyaya)

```ts
test("scored list ranks complete+stable product above empty one", async () => {
  const { upsertFeedProduct } = await import("../src/feeds-products");
  // Zengin ürün: tüm alanlar dolu, stok > 0
  await upsertFeedProduct(tenantId, { feedId, matchValue: "GOOD", name: "İyi Ürün", sku: "G1", gtin: "869000000001", brand: "Marka", category: "Oto", description: "Uzun açıklama", price: "100.00", priceConverted: "100.00", currency: "TRY", vat: "20", stock: 50, images: ["a.jpg"], dataHash: "g1" });
  // Zayıf ürün: alanlar boş, stok 0
  await upsertFeedProduct(tenantId, { feedId, matchValue: "BAD", name: "Kötü", price: "100.00", priceConverted: "100.00", currency: "TRY", stock: 0, images: [], dataHash: "b1" });

  const { listPotentialProductsPage, DEFAULT_OPPORTUNITY_WEIGHTS } = await import("../src/opportunities");
  const page = await listPotentialProductsPage(tenantId, {
    pageIndex: 0, pageSize: 10,
    targetMarginType: "percent", targetMarginValue: 40,
    weights: DEFAULT_OPPORTUNITY_WEIGHTS,
  });
  expect(page.total).toBe(2);
  expect(page.rows[0].matchValue).toBe("GOOD");    // skorla sıralı
  expect(page.rows[0].score).toBeGreaterThan(page.rows[1].score);
  expect(page.rows[1].matchValue).toBe("BAD");
});
```

- [ ] **Step 2: FAIL gör**

Run: `cd packages/db && pnpm vitest run test/opportunities.test.ts -t "scored list"`
Expected: FAIL — `listPotentialProductsPage is not a function`

- [ ] **Step 3: Skor SQL helper + `listPotentialProductsPage` yaz** (`opportunities.ts`'e ekle)

```ts
import { sql, and, desc, type SQL } from "drizzle-orm";

export type OppMarginType = "percent" | "fixed" | "multiplier";

/** marginPct: yalnız percent tipinde birim kâr yaklaşıklaması için kullanılır (fixed/multiplier v1'de percent'e indirgenir: fixed→0, multiplier→(x-1)*100). */
function marginPct(type: OppMarginType, value: number): number {
  if (type === "percent") return value;
  if (type === "multiplier") return (value - 1) * 100;
  return 0; // fixed: birim kâr fiyat-bağımsız; skorda kâr bileşeni nötr (0) kalır — v1 basitleştirmesi
}

/** Skor SQL ifadesi. p = feed_products tablosu (ana sorguda `feed_products` olarak). */
export function sellabilityScoreSql(weights: OpportunityWeights, mType: OppMarginType, mValue: number): SQL<number> {
  const p = schema.feedProducts;
  const mp = marginPct(mType, mValue);
  const wp = weights.profit, wd = weights.dataQuality, ws = weights.stockStability, wf = weights.priceStability;
  const wsum = Math.max(1, wp + wd + ws + wf);
  const profit = sql`LEAST(1, GREATEST(0, coalesce(${p.priceConverted},0) * ${mp} / 100.0 / 100.0))`;
  const dq = sql`((jsonb_array_length(${p.images}) > 0)::int + (coalesce(${p.gtin},'') <> '')::int + (coalesce(${p.category},'') <> '')::int + (coalesce(${p.brand},'') <> '')::int + (coalesce(${p.description},'') <> '')::int) / 5.0`;
  const stockStab = sql`coalesce((select avg((h.stock > 0)::int)::float from (select stock from feed_product_history where product_id = ${p.id} order by recorded_at desc limit 10) h), 0.5)`;
  const priceStab = sql`coalesce((select 1 - LEAST(1, coalesce(stddev_pop(price) / NULLIF(avg(price),0), 0)) from (select price from feed_product_history where product_id = ${p.id} order by recorded_at desc limit 10) h having count(*) >= 2), 0.5)`;
  const penalty = sql`((coalesce(NULLIF(${p.vat}::text,''),'0')::numeric = 0)::int * ${weights.penaltyNoVat} + (coalesce(${p.category},'') = '')::int * ${weights.penaltyNoCategory} + (coalesce(${p.gtin},'') = '')::int * ${weights.penaltyNoBarcode})`;
  return sql<number>`GREATEST(0, LEAST(100, ROUND(((${wp} * (${profit}) + ${wd} * (${dq}) + ${ws} * (${stockStab}) + ${wf} * (${priceStab})) / ${wsum}) * 100 - (${penalty}))))`;
}

export interface PotentialProductsQuery {
  pageIndex: number; pageSize: number;
  targetMarginType: OppMarginType; targetMarginValue: number;
  weights: OpportunityWeights;
  category?: string;        // Katman 2: seçili kategori
  search?: string;
}
export interface PotentialProductRow {
  id: string; feedId: string; matchValue: string; name: string | null; sku: string | null;
  brand: string | null; category: string | null; price: string | null; priceConverted: string | null;
  currency: string | null; vat: string | null; stock: number | null; images: string[]; score: number;
}

/** İşleme alınmamış (MSC'si yok), kaldırılmamış havuz ürünleri; skorla sıralı sayfa. */
export async function listPotentialProductsPage(tenantId: string, q: PotentialProductsQuery): Promise<{ rows: PotentialProductRow[]; total: number }> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts, m = schema.masterStockCards;
    const scoreExpr = sellabilityScoreSql(q.weights, q.targetMarginType, q.targetMarginValue);
    const conds: SQL[] = [
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
    ];
    if (q.category) conds.push(sql`coalesce(${p.category},'') = ${q.category}`);
    if (q.search) conds.push(sql`${p.name} ILIKE ${"%" + q.search + "%"}`);
    const where = and(...conds);
    const [{ value: total }] = await tx.select({ value: sql<number>`count(*)::int` }).from(p).where(where);
    const rows = await tx.select({
      id: p.id, feedId: p.feedId, matchValue: p.matchValue, name: p.name, sku: p.sku,
      brand: p.brand, category: p.category, price: p.price, priceConverted: p.priceConverted,
      currency: p.currency, vat: p.vat, stock: p.stock, images: p.images,
      score: scoreExpr,
    }).from(p).where(where).orderBy(desc(scoreExpr)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    return { rows: rows as PotentialProductRow[], total };
  });
}
```

> Not: `m` (master_stock_cards) join yerine `NOT EXISTS` alt-sorgusu kullanıldı — `feeds-products.ts`'teki `notConverted` (leftJoin) deseninin skor sıralamasıyla çakışmaması için daha güvenli. Kolon/isim doğrulaması için `packages/db/src/schema/feeds.ts:107-150` referans.

- [ ] **Step 4: PASS gör**

Run: `cd packages/db && pnpm vitest run test/opportunities.test.ts -t "scored list"`
Expected: PASS (GOOD skoru BAD'den büyük, sıralama doğru)

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/opportunities.ts packages/db/test/opportunities.test.ts
git commit -m "feat(db): sellability score sql + listPotentialProductsPage"
```

---

## Task 3: `getOpportunityCategories` — kategori agregasyonu (TDD)

**Files:**
- Modify: `packages/db/src/opportunities.ts`
- Test: `packages/db/test/opportunities.test.ts`

- [ ] **Step 1: Failing test ekle**

```ts
test("categories aggregate product count + potential profit, opportunity-sorted", async () => {
  const { upsertFeedProduct } = await import("../src/feeds-products");
  // 'Oto' zaten 1 ürün (GOOD) içeriyor; 'Kırtasiye' iki ucuz ürün ekle
  await upsertFeedProduct(tenantId, { feedId, matchValue: "K1", name: "Kalem", category: "Kırtasiye", price: "10", priceConverted: "10", currency: "TRY", vat: "20", stock: 5, gtin: "8690000000010", brand: "X", description: "d", images: ["k.jpg"], dataHash: "k1" });
  await upsertFeedProduct(tenantId, { feedId, matchValue: "K2", name: "Defter", category: "Kırtasiye", price: "20", priceConverted: "20", currency: "TRY", vat: "20", stock: 5, gtin: "8690000000011", brand: "X", description: "d", images: ["d.jpg"], dataHash: "k2" });

  const { getOpportunityCategories, DEFAULT_OPPORTUNITY_WEIGHTS } = await import("../src/opportunities");
  const cats = await getOpportunityCategories(tenantId, { targetMarginType: "percent", targetMarginValue: 40, weights: DEFAULT_OPPORTUNITY_WEIGHTS });
  const oto = cats.find((c) => c.category === "Oto");
  const kirtasiye = cats.find((c) => c.category === "Kırtasiye");
  expect(oto?.productCount).toBe(1);
  expect(kirtasiye?.productCount).toBe(2);
  // 'Oto' ürünü daha pahalı (100₺) → birim potansiyel kâr daha yüksek
  expect(Number(oto?.potentialProfit)).toBeGreaterThan(0);
  // Fırsat skoruna göre azalan sıralı
  for (let i = 1; i < cats.length; i++) expect(cats[i - 1].opportunityScore).toBeGreaterThanOrEqual(cats[i].opportunityScore);
});
```

- [ ] **Step 2: FAIL gör**

Run: `cd packages/db && pnpm vitest run test/opportunities.test.ts -t "categories aggregate"`
Expected: FAIL — `getOpportunityCategories is not a function`

- [ ] **Step 3: `getOpportunityCategories` yaz** (`opportunities.ts`'e ekle)

```ts
export interface OpportunityCategory {
  category: string;            // "" → "Kategorisiz"
  productCount: number;
  avgScore: number;            // ort. satılabilirlik skoru
  avgDataQuality: number;      // 0..100
  potentialProfit: string;     // toplam birim potansiyel kâr (₺, yaklaşık)
  opportunityScore: number;    // sıralama anahtarı = avgScore (v1)
}

export async function getOpportunityCategories(tenantId: string, opts: { targetMarginType: OppMarginType; targetMarginValue: number; weights: OpportunityWeights }): Promise<OpportunityCategory[]> {
  return withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const score = sellabilityScoreSql(opts.weights, opts.targetMarginType, opts.targetMarginValue);
    const mp = marginPct(opts.targetMarginType, opts.targetMarginValue);
    const dq = sql`((jsonb_array_length(${p.images}) > 0)::int + (coalesce(${p.gtin},'') <> '')::int + (coalesce(${p.category},'') <> '')::int + (coalesce(${p.brand},'') <> '')::int + (coalesce(${p.description},'') <> '')::int) / 5.0`;
    const where = and(
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
    );
    const rows = await tx.select({
      category: sql<string>`coalesce(NULLIF(${p.category},''), 'Kategorisiz')`,
      productCount: sql<number>`count(*)::int`,
      avgScore: sql<number>`round(avg(${score}))::int`,
      avgDataQuality: sql<number>`round(avg(${dq}) * 100)::int`,
      potentialProfit: sql<string>`round(sum(coalesce(${p.priceConverted},0) * ${mp} / 100.0), 2)::text`,
    }).from(p).where(where)
      .groupBy(sql`coalesce(NULLIF(${p.category},''), 'Kategorisiz')`)
      .orderBy(sql`avg(${score}) desc`);
    return rows.map((r) => ({ ...r, opportunityScore: r.avgScore })) as OpportunityCategory[];
  });
}
```

- [ ] **Step 4: PASS gör**

Run: `cd packages/db && pnpm vitest run test/opportunities.test.ts`
Expected: PASS (tüm opportunities testleri)

- [ ] **Step 5: index export + commit**

`packages/db/src/index.ts`'e ekle (mevcut export bloğu desenini izle):
```ts
export { getOpportunityWeights, updateOpportunityWeights, DEFAULT_OPPORTUNITY_WEIGHTS, getOpportunityCategories, listPotentialProductsPage, sellabilityScoreSql } from "./opportunities";
export type { OpportunityWeights, OpportunityCategory, PotentialProductRow, PotentialProductsQuery, OppMarginType } from "./opportunities";
```

```bash
git add packages/db/src/opportunities.ts packages/db/src/index.ts packages/db/test/opportunities.test.ts
git commit -m "feat(db): getOpportunityCategories + exports"
```

---

## Task 4: `bulkConvertToMsc` hedef marj eklentisi

**Files:**
- Modify: `apps/web/src/app/(with-layout)/feeds/products/mscActions.ts`

- [ ] **Step 1: Mevcut imzayı oku**

Run: `grep -n "bulkConvertToMsc" apps/web/src/app/(with-layout)/feeds/products/mscActions.ts`
Amaç: mevcut `bulkConvertToMsc(ids)` gövdesini ve MSC oluşturma çağrısını (marginType/marginValue set eden yer) görmek.

- [ ] **Step 2: İmzaya opsiyonel marj ekle**

`bulkConvertToMsc(ids: string[])` → `bulkConvertToMsc(ids: string[], margin?: { type: "percent" | "fixed" | "multiplier"; value: number })`.
Gövdede MSC oluşturulurken `margin` doluysa `marginType`/`marginValue` bunlarla set edilir; boşsa mevcut varsayılan davranış korunur (feed varsayılan marjı). Mevcut çağrı yerleri (`PoolProductsGrid.tsx` bulkActions) `margin` vermeden çağırmaya devam eder → geriye dönük uyumlu.

> Gerçek kod, Step 1'de görülen mevcut MSC-oluşturma satırına göre yazılır (DRY: aynı oluşturma fonksiyonuna `marginType`/`marginValue` geçir). Placeholder bırakma; Step 1 çıktısındaki fonksiyonu birebir genişlet.

- [ ] **Step 3: tsc**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"`
Expected: baseline (28) — artış yok.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/(with-layout)/feeds/products/mscActions.ts
git commit -m "feat(msc): bulkConvertToMsc accepts optional target margin"
```

---

## Task 5: nav-data — Pazarlama grubu

**Files:**
- Modify: `apps/web/src/components/layout/nav-data.ts`

- [ ] **Step 1: Icon import ekle**

`nav-data.ts` import satırına `Megaphone` ekle (lucide-react; mevcut import listesine).

- [ ] **Step 2: Pazarlama NavGroup ekle**

Mevcut `NavGroup` dizisine (Raporlar grubunun yakınına) ekle:
```ts
{
  label: "Pazarlama",
  icon: Megaphone,
  items: [
    { label: "Potansiyel Ürünler", href: "/marketing/opportunities", icon: Rocket },
  ],
},
```
> `Rocket` zaten import'luysa kullan; değilse import'a ekle. Grup nesnesinin şekli mevcut gruplarla (label/icon/items) birebir aynı olmalı.

- [ ] **Step 3: tsc + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"` → baseline.
```bash
git add apps/web/src/components/layout/nav-data.ts
git commit -m "feat(nav): Pazarlama menü grubu + Potansiyel Ürünler"
```

---

## Task 6: Server actions

**Files:**
- Create: `apps/web/src/app/(with-layout)/marketing/opportunities/actions.ts`

- [ ] **Step 1: actions.ts yaz**

```ts
"use server";
import {
  getOpportunityCategories, listPotentialProductsPage, getOpportunityWeights, updateOpportunityWeights,
  type OpportunityWeights, type OppMarginType, type PotentialProductRow,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export interface Margin { type: OppMarginType; value: number }

export async function fetchOpportunityCategories(margin: Margin) {
  const tid = await currentTenantId();
  if (!tid) return [];
  const weights = await getOpportunityWeights(tid);
  return getOpportunityCategories(tid, { targetMarginType: margin.type, targetMarginValue: margin.value, weights });
}

export async function fetchPotentialProducts(args: { pageIndex: number; pageSize: number; margin: Margin; category?: string; search?: string }): Promise<{ rows: PotentialProductRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const weights = await getOpportunityWeights(tid);
  return listPotentialProductsPage(tid, {
    pageIndex: args.pageIndex, pageSize: args.pageSize,
    targetMarginType: args.margin.type, targetMarginValue: args.margin.value,
    weights, category: args.category, search: args.search,
  });
}

export async function fetchOpportunityWeights(): Promise<OpportunityWeights | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getOpportunityWeights(tid);
}

export async function saveOpportunityWeights(patch: Partial<OpportunityWeights>): Promise<{ ok: true; weights: OpportunityWeights } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok" };
  const weights = await updateOpportunityWeights(tid, patch);
  return { ok: true, weights };
}
```

- [ ] **Step 2: tsc + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -E "opportunities/actions"` → boş (hata yok).
```bash
git add apps/web/src/app/(with-layout)/marketing/opportunities/actions.ts
git commit -m "feat(marketing): potential products server actions"
```

---

## Task 7: ScoreWeightsPanel bileşeni

**Files:**
- Create: `apps/web/src/app/(with-layout)/marketing/opportunities/ScoreWeightsPanel.tsx`

- [ ] **Step 1: Panel yaz** — dişli/aç-kapa, sayı girişleri, Kaydet + Varsayılana dön

```tsx
"use client";
import React from "react";
import { toast } from "sonner";
import { SlidersHorizontal, Loader2, RotateCcw } from "lucide-react";
import type { OpportunityWeights } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveOpportunityWeights } from "./actions";

const DEFAULTS: OpportunityWeights = { profit: 35, dataQuality: 25, stockStability: 20, priceStability: 10, penaltyNoVat: 10, penaltyNoCategory: 10, penaltyNoBarcode: 5 };
const POS: { k: keyof OpportunityWeights; label: string }[] = [
  { k: "profit", label: "Kâr potansiyeli" }, { k: "dataQuality", label: "Veri kalitesi" },
  { k: "stockStability", label: "Stok istikrarı" }, { k: "priceStability", label: "Fiyat istikrarı" },
];
const PEN: { k: keyof OpportunityWeights; label: string }[] = [
  { k: "penaltyNoVat", label: "KDV yok cezası" }, { k: "penaltyNoCategory", label: "Kategori yok cezası" }, { k: "penaltyNoBarcode", label: "Barkod yok cezası" },
];

export function ScoreWeightsPanel({ initial, onSaved }: { initial: OpportunityWeights; onSaved: (w: OpportunityWeights) => void }) {
  const [open, setOpen] = React.useState(false);
  const [w, setW] = React.useState<OpportunityWeights>(initial);
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof OpportunityWeights, v: string) => setW((s) => ({ ...s, [k]: Number(v) || 0 }));
  const save = async () => {
    setBusy(true);
    const r = await saveOpportunityWeights(w);
    setBusy(false);
    if (r.ok) { toast.success("Ağırlıklar kaydedildi"); onSaved(r.weights); }
    else toast.error(r.error);
  };
  return (
    <div className="rounded-lg border">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2.5 text-sm font-medium hover:bg-muted/40">
        <SlidersHorizontal className="size-4 text-muted-foreground" /> Skor Ağırlıkları
        <span className="ml-auto text-xs text-muted-foreground">{open ? "gizle" : "düzenle"}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t p-3">
          <p className="text-xs text-muted-foreground">Pozitif ağırlıklar 100'e normalize edilir (göreli önem). Cezalar skordan sabit puan düşer.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {POS.map(({ k, label }) => (
              <div key={k} className="space-y-1"><Label className="text-xs">{label}</Label><Input type="number" value={w[k]} onChange={(e) => set(k, e.target.value)} /></div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {PEN.map(({ k, label }) => (
              <div key={k} className="space-y-1"><Label className="text-xs">{label}</Label><Input type="number" value={w[k]} onChange={(e) => set(k, e.target.value)} /></div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setW(DEFAULTS)}><RotateCcw className="size-4" /> Varsayılana dön</Button>
            <Button type="button" size="sm" disabled={busy} onClick={save}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: tsc + commit**

```bash
git add apps/web/src/app/(with-layout)/marketing/opportunities/ScoreWeightsPanel.tsx
git commit -m "feat(marketing): score weights panel"
```

---

## Task 8: BuildStoreModal ("Mağaza Kur")

**Files:**
- Create: `apps/web/src/app/(with-layout)/marketing/opportunities/BuildStoreModal.tsx`

**Bağımlılık:** kanal listesi için mevcut `listPublishTargets()` (bkz. `apps/web/src/app/(with-layout)/msc/actions.ts`), convert için `bulkConvertToMsc(ids, margin)` (Task 4), yayın için `bulkPublishManual(ids, channelId)`.

- [ ] **Step 1: Modal yaz** — hedef marj (tip+değer) + kanal seçimi → convert → publish

```tsx
"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { listPublishTargets, bulkPublishManual } from "../../msc/actions";
import { bulkConvertToMsc } from "../../feeds/products/mscActions";
import type { Margin } from "./actions";

export function BuildStoreModal({ ids, margin, onDone, onClose }: { ids: string[]; margin: Margin; onDone: () => void; onClose: () => void }) {
  const [targets, setTargets] = React.useState<{ id: string; name: string; type: string }[]>([]);
  const [channel, setChannel] = React.useState("");
  const [mType, setMType] = React.useState<Margin["type"]>(margin.type);
  const [mValue, setMValue] = React.useState(String(margin.value));
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { listPublishTargets().then(setTargets).catch(() => {}); }, []);
  const run = async () => {
    if (!channel) { toast.error("Bir site seçin"); return; }
    setBusy(true);
    const conv = await bulkConvertToMsc(ids, { type: mType, value: Number(mValue) || 0 });
    // bulkConvertToMsc dönüşünde oluşan MSC id'leri döner (Task 4'te sağlanır: { created, mscIds }).
    const pub = await bulkPublishManual(conv.mscIds ?? [], channel);
    setBusy(false);
    if (pub.ok) { toast.success(`${conv.created} ürün işleme alındı, ${pub.published} yayınlandı`); onDone(); }
    else toast.error(pub.error ?? "Yayınlanamadı");
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{ids.length} ürün, hedef marjla işleme alınıp seçilen siteye yayınlanacak.</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1"><Label>Marj Tipi</Label>
          <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
        </div>
        <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} /></div>
      </div>
      <div className="space-y-1"><Label>Hedef Site</Label>
        <SearchSelect value={channel} onChange={setChannel} options={targets.map((t) => ({ value: t.id, label: `${t.name} (${t.type === "smartstore" ? "SmartStore" : "WooCommerce"})` }))} allLabel="— Site seçin —" placeholder="Site" />
      </div>
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
        <Button onClick={run} disabled={busy || !channel}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Store className="size-4" />} Kur ve Yayınla</Button>
      </div>
    </div>
  );
}
```

> **Task 4 bağı:** `bulkConvertToMsc` dönüşü oluşan MSC id'lerini içermeli (`{ created: number; mscIds: string[] }`). Task 4 Step 2'de dönüş tipi buna göre genişletilir (mevcut dönüş yalnız sayı ise `mscIds` eklenir; yayının doğru id'lere gitmesi için gerekli).

- [ ] **Step 2: tsc + commit**

```bash
git add apps/web/src/app/(with-layout)/marketing/opportunities/BuildStoreModal.tsx
git commit -m "feat(marketing): build-store modal (convert + publish chain)"
```

---

## Task 9: OpportunitiesClient — iki katmanlı ekran

**Files:**
- Create: `apps/web/src/app/(with-layout)/marketing/opportunities/OpportunitiesClient.tsx`

Desen: `PoolProductsGrid.tsx` (DataGrid + filtre + seçim). Bu bileşen:
1. Üst: hedef marj girişi + `ScoreWeightsPanel` + kategori kartları (`fetchOpportunityCategories`).
2. Kategori seçilince: `DataGrid` ile skorlu ürünler (`fetchPotentialProducts`), satır seçimi, üstte projeksiyon özeti + dürüstlük notu, "Mağaza Kur" butonu → `BuildStoreModal`.

- [ ] **Step 1: Client yaz**

```tsx
"use client";
import React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { OpportunityCategory, OpportunityWeights, PotentialProductRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { Store, Info, ChevronLeft } from "lucide-react";
import { ScoreWeightsPanel } from "./ScoreWeightsPanel";
import { BuildStoreModal } from "./BuildStoreModal";
import { fetchOpportunityCategories, fetchPotentialProducts, type Margin } from "./actions";

const fmtTRY = (v: number | string) => `₺ ${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;

export function OpportunitiesClient({ initialWeights }: { initialWeights: OpportunityWeights }) {
  const [mType, setMType] = React.useState<Margin["type"]>("percent");
  const [mValue, setMValue] = React.useState("40");
  const margin: Margin = React.useMemo(() => ({ type: mType, value: Number(mValue) || 0 }), [mType, mValue]);
  const [weights, setWeights] = React.useState(initialWeights);
  const [cats, setCats] = React.useState<OpportunityCategory[] | null>(null);
  const [selectedCat, setSelectedCat] = React.useState<string | null>(null);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [buildOpen, setBuildOpen] = React.useState(false);

  const loadCats = React.useCallback(() => {
    fetchOpportunityCategories(margin).then(setCats);
  }, [margin]);
  React.useEffect(() => { loadCats(); }, [loadCats, weights]);

  const columns = React.useMemo<ColumnDef<PotentialProductRow, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
      const img = row.original.images?.[0];
      // eslint-disable-next-line @next/next/no-img-element
      return img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />;
    } },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <span className="block max-w-[240px] truncate font-medium">{row.original.name ?? row.original.matchValue}</span> },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "priceConverted", header: "Fiyat (₺)", cell: ({ row }) => row.original.priceConverted ? fmtTRY(row.original.priceConverted) : "—" },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { accessorKey: "score", header: "Skor", cell: ({ getValue }) => {
      const s = getValue() as number;
      const v = s >= 70 ? "success" : s >= 40 ? "secondary" : "outline";
      return <Badge variant={v as "success" | "secondary" | "outline"}>{s}</Badge>;
    } },
  ], []);

  return (
    <div className="space-y-4">
      {/* Hedef marj + ağırlıklar */}
      <Card><CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label>Hedef Marj Tipi</Label>
            <SearchSelect value={mType} onChange={(v) => setMType(v as Margin["type"])} options={[{ value: "percent", label: "Yüzde (%)" }, { value: "multiplier", label: "Katına (×)" }, { value: "fixed", label: "Sabit (₺)" }]} />
          </div>
          <div className="space-y-1"><Label>Değer</Label><Input type="number" value={mValue} onChange={(e) => setMValue(e.target.value)} className="w-28" /></div>
          <Button variant="outline" onClick={loadCats}>Uygula</Button>
        </div>
        <ScoreWeightsPanel initial={weights} onSaved={setWeights} />
      </CardContent></Card>

      {!selectedCat ? (
        /* Katman 1: kategori kartları */
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cats?.map((c) => (
            <button key={c.category} type="button" onClick={() => { setSelectedCat(c.category); setSelIds([]); setReloadKey((k) => k + 1); }}
              className="rounded-xl border p-4 text-left transition-colors hover:border-primary/50">
              <div className="flex items-center justify-between"><span className="font-medium">{c.category}</span><Badge variant="secondary">skor {c.avgScore}</Badge></div>
              <div className="mt-2 text-sm text-muted-foreground">{c.productCount.toLocaleString("tr-TR")} ürün · veri %{c.avgDataQuality}</div>
              <div className="mt-1 text-sm font-medium text-emerald-600">Potansiyel kâr: {fmtTRY(c.potentialProfit)}</div>
            </button>
          ))}
          {cats && cats.length === 0 && <p className="text-sm text-muted-foreground">Havuzda işleme alınabilir ürün bulunamadı.</p>}
        </div>
      ) : (
        /* Katman 2: skorlu ürünler */
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelectedCat(null)}><ChevronLeft className="size-4" /> Kategoriler</Button>
            <span className="text-sm font-medium">{selectedCat}</span>
          </div>
          <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
            <Info className="mt-0.5 size-4 shrink-0" /> Projeksiyon <strong>birim-başı potansiyel kâr</strong>dır; garanti satış/ciro değildir. Gerçek pazar fiyatı ileride barkodla eklenecek.
          </div>
          {selIds.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
              <span className="text-sm font-medium"><span className="text-primary">{selIds.length}</span> ürün seçildi</span>
              <Button size="sm" onClick={() => setBuildOpen(true)}><Store className="size-4" /> Mağaza Kur ({selIds.length})</Button>
            </div>
          )}
          <Card><CardContent>
            <DataGrid<PotentialProductRow>
              columns={columns}
              fetcher={(q: DataGridQuery) => fetchPotentialProducts({ pageIndex: q.pageIndex, pageSize: q.pageSize, margin, category: selectedCat!, search: q.search })}
              getRowId={(r) => r.id}
              enableSelection
              onSelectionChange={setSelIds}
              reloadKey={reloadKey}
            />
          </CardContent></Card>
        </div>
      )}

      <Modal open={buildOpen} onClose={() => setBuildOpen(false)} title="Mağaza Kur">
        {buildOpen && <BuildStoreModal ids={selIds} margin={margin} onClose={() => setBuildOpen(false)} onDone={() => { setBuildOpen(false); setSelIds([]); setReloadKey((k) => k + 1); }} />}
      </Modal>
    </div>
  );
}
```

> `DataGridQuery` alanları (`pageIndex/pageSize/search/sort`) için `apps/web/src/components/Common/DataGrid.tsx` imzasını Step öncesi doğrula; `fetcher` dönüşü `{ rows, total }` olmalı.

- [ ] **Step 2: tsc**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -E "OpportunitiesClient"` → boş.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/app/(with-layout)/marketing/opportunities/OpportunitiesClient.tsx
git commit -m "feat(marketing): two-layer opportunities client"
```

---

## Task 10: page.tsx + son doğrulama

**Files:**
- Create: `apps/web/src/app/(with-layout)/marketing/opportunities/page.tsx`

- [ ] **Step 1: Sayfayı yaz** (desen: `reports/new/page.tsx`)

```tsx
import { redirect } from "next/navigation";
import { getOpportunityWeights } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { OpportunitiesClient } from "./OpportunitiesClient";

export const dynamic = "force-dynamic";

export default async function OpportunitiesPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const weights = await getOpportunityWeights(tid);
  return (
    <div>
      <PageHeader title="Potansiyel Ürünler" parent="Pazarlama" />
      <p className="mb-4 text-sm text-muted-foreground">Havuzdaki ürünleri satılabilirlik skoruna göre keşfet, hedef marjını belirle ve seçtiğin seti tek tıkla bir siteye kur.</p>
      <OpportunitiesClient initialWeights={weights} />
    </div>
  );
}
```

- [ ] **Step 2: Tüm DB testleri**

Run: `cd packages/db && pnpm vitest run test/opportunities.test.ts`
Expected: PASS (3 test)

- [ ] **Step 3: Web tsc — baseline korunuyor mu**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -c "error TS"`
Expected: **28** (baseline; artış yok). Artış varsa ilgili dosyayı düzelt.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/(with-layout)/marketing/opportunities/page.tsx
git commit -m "feat(marketing): Potansiyel Ürünler sayfası"
```

- [ ] **Step 5: Manuel doğrulama (kullanıcı yapar)**

Proje kuralı: izinsiz tarayıcı testi yok. Kullanıcı `pnpm dev` ile `/marketing/opportunities`'i açar: kategori kartları → bir kategori → skorlu ürünler → ağırlık paneliyle yeniden sıralama → seç → Mağaza Kur → convert+publish akışı.

---

## Self-review notları (planı yazan için)
- **Spec kapsam eşlemesi:** menü (T5) · skor+ağırlık ayarlı (T1–T3, T7) · kategori konseptleri (T3, T9) · hedef marj projeksiyonu + dürüstlük notu (T9) · Mağaza Kur convert+publish (T4, T8) · migration yok (T1 tenant.settings) — hepsi karşılandı.
- **Tip tutarlılığı:** `OppMarginType` = "percent"|"fixed"|"multiplier" her yerde aynı; `Margin` (web) ↔ `targetMarginType/Value` (db) eşlenik; `bulkConvertToMsc` dönüşü `{ created, mscIds }` (T4↔T8 bağı açıkça not edildi).
- **Bilinen v1 basitleştirmeleri:** `fixed` marj tipinde kâr skoru bileşeni nötr (0) — spec'teki "yaklaşık" ilkesine uygun; kategori metrikleri yaklaşık SQL, ürün satırı skoru hassas SQL.
- **Doğrulanacak varsayımlar (implementasyonda):** `bulkConvertToMsc` mevcut gövdesi (T4 Step 1), `DataGridQuery` alanları (T9), `listPublishTargets`/`bulkPublishManual` imzaları (T8).
