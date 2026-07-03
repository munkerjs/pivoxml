# Rakip Fiyat Takibi (Scraper) + Repricing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kayıtlı rakip sitelerden ürün fiyat/stoğunu (selector'la) periyodik çekip, yayınladığımız ürünle eşleştirmek ve rakip fiyatına göre — minimum marj tabanı korunarak — fiyatı otomatik güncellemek.

**Architecture:** Yeni tablolar (scrape_targets, competitor_links, competitor_observations, repricing_rules) + MSC'ye reprice override kolonları. Saf `extract` (HTML+selector → alanlar) ve `computeReprice` (rakip fiyat + marj tabanı → yeni fiyat) fonksiyonları TDD ile. Worker'da yeni BullMQ kuyruğu + cron zamanlayıcı (mevcut feed deseni). Ücretsiz kademeli fetch: HTTP+cheerio/xpath, JS'te Playwright yedeği (dinamik import, kurulu değilse atlanır). Reprice sonucu MSC'ye yazılır; `publishCore` fiyat yoluna eklenir; mevcut canlı senkron sitelere gönderir.

**Tech Stack:** Next 16 (App Router, server actions), Drizzle + Postgres (RLS via `withTenant`), BullMQ + cron-parser (mevcut worker), cheerio (CSS), xpath + @xmldom/xmldom (XPath), vitest.

**Spec:** `docs/superpowers/specs/2026-07-03-competitor-scraping-repricing-design.md`

---

## File Structure

**Yeni:**
- `packages/db/src/schema/scraper.ts` — tablolar + enumlar
- `packages/db/src/scrape-targets.ts` — target CRUD + zamanlı liste
- `packages/db/src/competitor-links.ts` — link CRUD + observation + geçmiş + last_* güncelleme
- `packages/db/src/repricing-rules.ts` — kural CRUD + aktif liste + reprice yazma/temizleme
- `apps/web/src/lib/scraper/extract.ts` (+ `.test.ts`) — SAF: html+selector → alanlar
- `apps/web/src/lib/scraper/reprice.ts` (+ `.test.ts`) — SAF: computeReprice
- `apps/web/src/lib/scraper/fetch.ts` — fetchHtml (UA) + headless yedeği (dinamik import)
- `apps/web/src/lib/scraper/engine.ts` — runScrapeTarget (fetch+extract+store+reprice)
- `apps/web/src/lib/scraper/queue.ts` — BullMQ scrape kuyruğu
- `apps/web/src/app/(with-layout)/pricing-rules/competitors/page.tsx` + `Targets.tsx` + `actions.ts`
- `apps/web/src/app/(with-layout)/msc/[id]/CompetitorTab.tsx` + `competitorActions.ts`

**Değişecek:**
- `packages/db/src/schema/feeds.ts` — masterStockCards reprice kolonları
- `packages/db/src/schema/index.ts`, `packages/db/src/index.ts` — barrel
- `packages/db/migrations/rls/0000_rls.sql` — RLS FOREACH
- `apps/web/src/lib/msc/publishCore.ts` — reprice override fiyat yolu
- `apps/web/worker/index.ts` — scrape scheduler + Worker
- `apps/web/src/components/layout/nav-data.ts` — "Rakip Fiyat Takibi"
- `apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx` — "Rakip Fiyatları" tabı

---

## Task 1: Paketler + enumlar + şema

**Files:**
- Modify: `apps/web/package.json` (deps)
- Modify: `packages/db/src/schema/feeds.ts`
- Create: `packages/db/src/schema/scraper.ts`
- Modify: `packages/db/src/schema/index.ts`

- [ ] **Step 1: Scraping paketlerini ekle**

Run:
```bash
pnpm --filter @velocity/web add cheerio xpath @xmldom/xmldom
```
Expected: paketler eklenir. (Ağ yoksa BLOCKED bildir.)

- [ ] **Step 2: MSC reprice kolonları**

`packages/db/src/schema/feeds.ts` — `masterStockCards` içine `stockStrategy` satırının altına ekle:
```typescript
  repricePrice: numeric("reprice_price", { precision: 14, scale: 4 }),
  repriceRuleId: uuid("reprice_rule_id"),
  repriceUpdatedAt: timestamp("reprice_updated_at", { withTimezone: true }),
```

- [ ] **Step 3: `scraper.ts` şeması**

`packages/db/src/schema/scraper.ts`:
```typescript
import { pgTable, pgEnum, uuid, text, boolean, integer, numeric, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./foundation";
import { masterStockCards } from "./feeds";

export const selectorType = pgEnum("selector_type", ["css", "xpath"]);
export const uaPreset = pgEnum("ua_preset", ["chrome", "googlebot", "bingbot", "custom"]);
export const targetHealth = pgEnum("target_health", ["ok", "failing"]);

/** Rakip site: selector seti + User-Agent + zamanlama. */
export const scrapeTargets = pgTable("scrape_targets", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull().default(""),
  active: boolean("active").notNull().default(true),
  uaPreset: uaPreset("ua_preset").notNull().default("chrome"),
  uaCustom: text("ua_custom"),
  brandSel: text("brand_sel"), brandType: selectorType("brand_type").notNull().default("css"),
  breadcrumbSel: text("breadcrumb_sel"), breadcrumbType: selectorType("breadcrumb_type").notNull().default("css"),
  priceSel: text("price_sel"), priceType: selectorType("price_type").notNull().default("css"),
  salePriceSel: text("sale_price_sel"), salePriceType: selectorType("sale_price_type").notNull().default("css"),
  skuSel: text("sku_sel"), skuType: selectorType("sku_type").notNull().default("css"),
  stockSel: text("stock_sel"), stockType: selectorType("stock_type").notNull().default("css"),
  cron: text("cron").notNull().default("manual"),
  scheduleActive: boolean("schedule_active").notNull().default(false),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  health: targetHealth("health").notNull().default("ok"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("scrape_targets_tenant_idx").on(t.tenantId) }));

/** Bir MSC ↔ rakip ürün URL. */
export const competitorLinks = pgTable("competitor_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  mscId: uuid("msc_id").notNull().references(() => masterStockCards.id, { onDelete: "cascade" }),
  targetId: uuid("target_id").notNull().references(() => scrapeTargets.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  lastPrice: numeric("last_price", { precision: 14, scale: 4 }),
  lastSalePrice: numeric("last_sale_price", { precision: 14, scale: 4 }),
  lastStock: text("last_stock"),
  lastScrapedAt: timestamp("last_scraped_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  mscIdx: index("competitor_links_msc_idx").on(t.mscId),
  targetIdx: index("competitor_links_target_idx").on(t.targetId),
  uniq: uniqueIndex("competitor_links_msc_url_uniq").on(t.mscId, t.url),
}));

/** Her başarılı çekimin fiyat geçmişi. */
export const competitorObservations = pgTable("competitor_observations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  linkId: uuid("link_id").notNull().references(() => competitorLinks.id, { onDelete: "cascade" }),
  price: numeric("price", { precision: 14, scale: 4 }),
  salePrice: numeric("sale_price", { precision: 14, scale: 4 }),
  stock: text("stock"), brand: text("brand"), category: text("category"), sku: text("sku"),
  scrapedAt: timestamp("scraped_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ linkIdx: index("competitor_observations_link_idx").on(t.linkId, t.scrapedAt) }));

export const repriceEffect = pgEnum("reprice_effect", ["percent_below", "fixed_below"]);
export const repriceScope = pgEnum("reprice_scope", ["all", "brand", "category"]);

/** Rakip fiyatına göre fiyatlandırma kuralı. */
export const repricingRules = pgTable("repricing_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  priority: integer("priority").notNull().default(0),
  scope: repriceScope("scope").notNull().default("all"),
  scopeValue: text("scope_value"),
  effectType: repriceEffect("effect_type").notNull().default("percent_below"),
  effectValue: numeric("effect_value", { precision: 10, scale: 2 }).notNull().default("0"),
  minMarginPct: numeric("min_margin_pct", { precision: 6, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ tenantIdx: index("repricing_rules_tenant_idx").on(t.tenantId) }));
```

- [ ] **Step 4: Şema barrel + migration + RLS**

`packages/db/src/schema/index.ts` sonuna: `export * from "./scraper";`

Run:
```bash
pnpm --filter @velocity/db exec drizzle-kit generate
DATABASE_URL="postgres://velocity:velocity@localhost:5433/velocity" pnpm --filter @velocity/db migrate
```
`packages/db/migrations/rls/0000_rls.sql` FOREACH dizisinin sonuna ekle: `,'scrape_targets','competitor_links','competitor_observations','repricing_rules'`
Sonra tekrar `... pnpm --filter @velocity/db migrate`. Expected: `migrations applied`.

- [ ] **Step 5: Typecheck + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -iE "scraper|feeds.ts|index.ts" | head` (boş bekleniyor; feeds-pipeline/settings/msc.ts önceden var olan hatalar hariç).
```bash
git add packages/db apps/web/package.json pnpm-lock.yaml
git commit -m "feat(db): scraper + repricing şeması, MSC reprice kolonları, scraping paketleri"
```

---

## Task 2: Saf `extract` (TDD)

**Files:**
- Create: `apps/web/src/lib/scraper/extract.ts`
- Test: `apps/web/src/lib/scraper/extract.test.ts`

- [ ] **Step 1: Failing test**

`apps/web/src/lib/scraper/extract.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import { parsePrice, extract, type Selectors } from "./extract";

describe("parsePrice", () => {
  it("TR formatını sayıya çevirir", () => {
    expect(parsePrice("1.234,56 ₺")).toBeCloseTo(1234.56, 2);
    expect(parsePrice("₺89,00")).toBeCloseTo(89, 2);
    expect(parsePrice("2500")).toBeCloseTo(2500, 2);
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("stokta yok")).toBeNull();
  });
});

const html = `<html><body>
  <span class="brand">Uni</span>
  <nav class="bc"><a>Kırtasiye</a><a>Kalem</a></nav>
  <div class="price">₺100,00</div>
  <div class="sale">₺85,50</div>
  <span class="sku">SKU-9</span>
  <div class="stock">Stokta</div>
</body></html>`;

const sels: Selectors = {
  brandSel: ".brand", brandType: "css",
  breadcrumbSel: ".bc a", breadcrumbType: "css",
  priceSel: ".price", priceType: "css",
  salePriceSel: ".sale", salePriceType: "css",
  skuSel: ".sku", skuType: "css",
  stockSel: ".stock", stockType: "css",
};

describe("extract (css)", () => {
  it("alanları çıkarır ve fiyatı normalize eder", () => {
    const r = extract(html, sels);
    expect(r.brand).toBe("Uni");
    expect(r.category).toBe("Kırtasiye › Kalem");
    expect(r.price).toBeCloseTo(100, 2);
    expect(r.salePrice).toBeCloseTo(85.5, 2);
    expect(r.sku).toBe("SKU-9");
    expect(r.stock).toBe("Stokta");
  });
  it("bulunamayan selector null döner (patlamaz)", () => {
    const r = extract(html, { ...sels, priceSel: ".yok" });
    expect(r.price).toBeNull();
  });
});
```

- [ ] **Step 2: Testi çalıştır — FAIL**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/scraper/extract.test.ts`
Expected: FAIL ("Cannot find module './extract'").

- [ ] **Step 3: `extract.ts`**

`apps/web/src/lib/scraper/extract.ts`:
```typescript
import * as cheerio from "cheerio";
import { DOMParser } from "@xmldom/xmldom";
import * as xpath from "xpath";

export interface Selectors {
  brandSel?: string | null; brandType: "css" | "xpath";
  breadcrumbSel?: string | null; breadcrumbType: "css" | "xpath";
  priceSel?: string | null; priceType: "css" | "xpath";
  salePriceSel?: string | null; salePriceType: "css" | "xpath";
  skuSel?: string | null; skuType: "css" | "xpath";
  stockSel?: string | null; stockType: "css" | "xpath";
}
export interface Extracted {
  brand: string | null; category: string | null; price: number | null; salePrice: number | null;
  sku: string | null; stock: string | null;
}

/** "1.234,56 ₺" → 1234.56. Sayı yoksa null. */
export function parsePrice(s: string | null): number | null {
  if (!s) return null;
  const m = s.replace(/\s/g, "").match(/[\d.,]+/);
  if (!m) return null;
  let t = m[0];
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); // TR: nokta binlik, virgül ondalık
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

/** Bir selector (css|xpath) ile eşleşen tüm metinleri döndürür. Hata/eşleşme yoksa []. */
function selectAll(html: string, sel: string | null | undefined, type: "css" | "xpath"): string[] {
  if (!sel) return [];
  try {
    if (type === "css") {
      const $ = cheerio.load(html);
      return $(sel).map((_, el) => $(el).text().trim()).get().filter(Boolean);
    }
    const doc = new DOMParser({ errorHandler: () => {} }).parseFromString(html, "text/html");
    const nodes = xpath.select(sel, doc as unknown as Node) as unknown as { textContent?: string; nodeValue?: string }[];
    return (Array.isArray(nodes) ? nodes : [nodes]).map((n) => (n?.textContent ?? n?.nodeValue ?? "").trim()).filter(Boolean);
  } catch { return []; }
}
const first = (a: string[]): string | null => (a.length ? a[0] : null);

export function extract(html: string, s: Selectors): Extracted {
  const bc = selectAll(html, s.breadcrumbSel, s.breadcrumbType);
  return {
    brand: first(selectAll(html, s.brandSel, s.brandType)),
    category: bc.length ? bc.join(" › ") : null,
    price: parsePrice(first(selectAll(html, s.priceSel, s.priceType))),
    salePrice: parsePrice(first(selectAll(html, s.salePriceSel, s.salePriceType))),
    sku: first(selectAll(html, s.skuSel, s.skuType)),
    stock: first(selectAll(html, s.stockSel, s.stockType)),
  };
}
```

- [ ] **Step 4: Testi çalıştır — PASS**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/scraper/extract.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**
```bash
git add apps/web/src/lib/scraper/extract.ts apps/web/src/lib/scraper/extract.test.ts
git commit -m "feat(scraper): saf extract (css/xpath + fiyat normalizasyonu) + testler"
```

---

## Task 3: Saf `computeReprice` (TDD)

**Files:**
- Create: `apps/web/src/lib/scraper/reprice.ts`
- Test: `apps/web/src/lib/scraper/reprice.test.ts`

- [ ] **Step 1: Failing test**

`apps/web/src/lib/scraper/reprice.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import { computeReprice } from "./reprice";

const base = { netCostTRY: 100, currentSalePrice: 200, minMarginPct: 20 };

describe("computeReprice", () => {
  it("percent_below: rakibin %5 altı", () => {
    expect(computeReprice({ ...base, competitorEffective: 180, effectType: "percent_below", effectValue: 5 })).toBeCloseTo(171, 2);
  });
  it("fixed_below: rakip − 10₺", () => {
    expect(computeReprice({ ...base, competitorEffective: 180, effectType: "fixed_below", effectValue: 10 })).toBeCloseTo(170, 2);
  });
  it("marj tabanının altına inmez", () => {
    // taban = 100*(1.20)=120; hedef=180*0.5=90 → 120
    expect(computeReprice({ ...base, competitorEffective: 180, effectType: "percent_below", effectValue: 50 })).toBeCloseTo(120, 2);
  });
  it("rakip bizden pahalıysa null (dokunma)", () => {
    // hedef=250*0.95=237.5 >= currentSalePrice 200 → null
    expect(computeReprice({ ...base, competitorEffective: 250, effectType: "percent_below", effectValue: 5 })).toBeNull();
  });
  it("rakip fiyatı 0/negatifse null", () => {
    expect(computeReprice({ ...base, competitorEffective: 0, effectType: "percent_below", effectValue: 5 })).toBeNull();
  });
});
```

- [ ] **Step 2: FAIL**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/scraper/reprice.test.ts` → FAIL.

- [ ] **Step 3: `reprice.ts`**

`apps/web/src/lib/scraper/reprice.ts`:
```typescript
export interface RepriceInput {
  competitorEffective: number;   // en düşük rakip etkin fiyatı (KDV-hariç değil, rakibin gösterdiği fiyat)
  netCostTRY: number;
  currentSalePrice: number;      // MSC'nin normal (repricesiz) satış fiyatı
  effectType: "percent_below" | "fixed_below";
  effectValue: number;
  minMarginPct: number;
}

/** Rakip fiyatına göre yeni satış fiyatı; marj tabanı korunur. Gerek yoksa null. */
export function computeReprice(i: RepriceInput): number | null {
  if (!(i.competitorEffective > 0)) return null;
  const target = i.effectType === "percent_below"
    ? i.competitorEffective * (1 - (i.effectValue || 0) / 100)
    : i.competitorEffective - (i.effectValue || 0);
  if (target >= i.currentSalePrice) return null; // rakip bizden pahalı/eşit → normal fiyat kalsın
  const floor = i.netCostTRY * (1 + (i.minMarginPct || 0) / 100);
  return Math.max(target, floor);
}
```

- [ ] **Step 4: PASS**

Run: `pnpm --filter @velocity/web exec vitest run src/lib/scraper/reprice.test.ts` → PASS.

- [ ] **Step 5: Commit**
```bash
git add apps/web/src/lib/scraper/reprice.ts apps/web/src/lib/scraper/reprice.test.ts
git commit -m "feat(scraper): saf computeReprice (marj tabanı + geri dönüş) + testler"
```

---

## Task 4: DB modülleri (targets, links, rules)

**Files:**
- Create: `packages/db/src/scrape-targets.ts`, `packages/db/src/competitor-links.ts`, `packages/db/src/repricing-rules.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: `scrape-targets.ts`**

`packages/db/src/scrape-targets.ts`:
```typescript
import { and, eq, asc } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";

export type ScrapeTargetRow = typeof schema.scrapeTargets.$inferSelect;
export type ScrapeTargetInput = Partial<Omit<typeof schema.scrapeTargets.$inferInsert, "id" | "tenantId">>;

export async function listScrapeTargets(tenantId: string): Promise<ScrapeTargetRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.scrapeTargets).where(eq(schema.scrapeTargets.tenantId, tenantId)).orderBy(asc(schema.scrapeTargets.name)));
}
export async function getScrapeTarget(tenantId: string, id: string): Promise<ScrapeTargetRow | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select().from(schema.scrapeTargets).where(eq(schema.scrapeTargets.id, id)).limit(1);
    return r ?? null;
  });
}
export async function createScrapeTarget(tenantId: string, input: ScrapeTargetInput & { name: string }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.scrapeTargets).values({ tenantId, ...input } as typeof schema.scrapeTargets.$inferInsert).returning({ id: schema.scrapeTargets.id });
    return { id: r.id };
  });
}
export async function updateScrapeTarget(tenantId: string, id: string, patch: ScrapeTargetInput): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.scrapeTargets).set({ ...patch, updatedAt: new Date() }).where(eq(schema.scrapeTargets.id, id)));
}
export async function deleteScrapeTarget(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.scrapeTargets).where(eq(schema.scrapeTargets.id, id)));
}
export async function setTargetHealth(tenantId: string, id: string, health: "ok" | "failing"): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.scrapeTargets).set({ health, lastRunAt: new Date(), updatedAt: new Date() }).where(eq(schema.scrapeTargets.id, id)));
}
/** Zamanlı (schedule_active + cron≠manual) tüm target'lar (RLS-bypass, worker için). */
export async function listScheduledTargets(): Promise<{ id: string; tenantId: string; cron: string }[]> {
  const rows = await getDb().select({ id: schema.scrapeTargets.id, tenantId: schema.scrapeTargets.tenantId, cron: schema.scrapeTargets.cron })
    .from(schema.scrapeTargets).where(and(eq(schema.scrapeTargets.active, true), eq(schema.scrapeTargets.scheduleActive, true)));
  return rows;
}
```
Not: `listScheduledFeeds` deseni gibi RLS-bypass `getDb()` kullanır (worker cron tenant-agnostik).

- [ ] **Step 2: `competitor-links.ts`**

`packages/db/src/competitor-links.ts`:
```typescript
import { and, eq, asc, desc } from "drizzle-orm";
import { withTenant, getDb } from "./client";
import * as schema from "./schema";

export type CompetitorLinkRow = typeof schema.competitorLinks.$inferSelect;

export async function listLinksForMsc(tenantId: string, mscId: string): Promise<CompetitorLinkRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.competitorLinks).where(eq(schema.competitorLinks.mscId, mscId)).orderBy(asc(schema.competitorLinks.createdAt)));
}
export async function addCompetitorLink(tenantId: string, input: { mscId: string; targetId: string; url: string }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.competitorLinks).values({ tenantId, ...input }).onConflictDoNothing().returning({ id: schema.competitorLinks.id });
    return { id: r?.id ?? "" };
  });
}
export async function deleteCompetitorLink(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.competitorLinks).where(eq(schema.competitorLinks.id, id)));
}
export async function listObservations(tenantId: string, linkId: string, limit = 60): Promise<(typeof schema.competitorObservations.$inferSelect)[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.competitorObservations).where(eq(schema.competitorObservations.linkId, linkId)).orderBy(desc(schema.competitorObservations.scrapedAt)).limit(limit));
}
/** Worker (RLS-bypass): bir target'ın tüm linkleri (msc + tenant ile). */
export async function listLinksForTargetAdmin(targetId: string): Promise<{ id: string; tenantId: string; mscId: string; url: string }[]> {
  return getDb().select({ id: schema.competitorLinks.id, tenantId: schema.competitorLinks.tenantId, mscId: schema.competitorLinks.mscId, url: schema.competitorLinks.url })
    .from(schema.competitorLinks).where(eq(schema.competitorLinks.targetId, targetId));
}
/** Worker: çekim sonucu yaz (observation + last_*). */
export async function recordObservation(tenantId: string, linkId: string, o: { price: number | null; salePrice: number | null; stock: string | null; brand: string | null; category: string | null; sku: string | null; error?: string | null }): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    if (o.error) {
      await tx.update(schema.competitorLinks).set({ lastError: o.error, lastScrapedAt: new Date() }).where(eq(schema.competitorLinks.id, linkId));
      return;
    }
    await tx.insert(schema.competitorObservations).values({
      tenantId, linkId, price: o.price != null ? String(o.price) : null, salePrice: o.salePrice != null ? String(o.salePrice) : null,
      stock: o.stock, brand: o.brand, category: o.category, sku: o.sku,
    });
    await tx.update(schema.competitorLinks).set({
      lastPrice: o.price != null ? String(o.price) : null, lastSalePrice: o.salePrice != null ? String(o.salePrice) : null,
      lastStock: o.stock, lastScrapedAt: new Date(), lastError: null,
    }).where(eq(schema.competitorLinks.id, linkId));
  });
}
```

- [ ] **Step 3: `repricing-rules.ts`**

`packages/db/src/repricing-rules.ts`:
```typescript
import { and, eq, asc } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type RepricingRuleRow = typeof schema.repricingRules.$inferSelect;
export type RepricingRuleInput = Partial<Omit<typeof schema.repricingRules.$inferInsert, "id" | "tenantId">>;

export async function listRepricingRules(tenantId: string): Promise<RepricingRuleRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.repricingRules).where(eq(schema.repricingRules.tenantId, tenantId)).orderBy(asc(schema.repricingRules.priority)));
}
export async function listActiveRepricingRules(tenantId: string): Promise<RepricingRuleRow[]> {
  return withTenant(tenantId, (tx) => tx.select().from(schema.repricingRules).where(and(eq(schema.repricingRules.tenantId, tenantId), eq(schema.repricingRules.isActive, true))).orderBy(asc(schema.repricingRules.priority)));
}
export async function createRepricingRule(tenantId: string, input: RepricingRuleInput & { name: string }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.insert(schema.repricingRules).values({ tenantId, ...input } as typeof schema.repricingRules.$inferInsert).returning({ id: schema.repricingRules.id });
    return { id: r.id };
  });
}
export async function updateRepricingRule(tenantId: string, id: string, patch: RepricingRuleInput): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.repricingRules).set({ ...patch, updatedAt: new Date() }).where(eq(schema.repricingRules.id, id)));
}
export async function deleteRepricingRule(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(schema.repricingRules).where(eq(schema.repricingRules.id, id)));
}
/** Reprice sonucu MSC'ye yaz (null = temizle → normal fiyata dön). */
export async function setMscReprice(tenantId: string, mscId: string, price: number | null, ruleId: string | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.masterStockCards).set({
    repricePrice: price != null ? String(price) : null, repriceRuleId: ruleId, repriceUpdatedAt: new Date(), updatedAt: new Date(),
  }).where(eq(schema.masterStockCards.id, mscId)));
}
```

- [ ] **Step 4: Barrel**

`packages/db/src/index.ts` sonuna ekle:
```typescript
export { listScrapeTargets, getScrapeTarget, createScrapeTarget, updateScrapeTarget, deleteScrapeTarget, setTargetHealth, listScheduledTargets } from "./scrape-targets";
export type { ScrapeTargetRow, ScrapeTargetInput } from "./scrape-targets";
export { listLinksForMsc, addCompetitorLink, deleteCompetitorLink, listObservations, listLinksForTargetAdmin, recordObservation } from "./competitor-links";
export type { CompetitorLinkRow } from "./competitor-links";
export { listRepricingRules, listActiveRepricingRules, createRepricingRule, updateRepricingRule, deleteRepricingRule, setMscReprice } from "./repricing-rules";
export type { RepricingRuleRow, RepricingRuleInput } from "./repricing-rules";
```

- [ ] **Step 5: Typecheck + commit**

Run: `pnpm --filter @velocity/db exec tsc --noEmit 2>&1 | grep -iE "scrape-targets|competitor-links|repricing-rules|index.ts" | head` (boş bekleniyor).
```bash
git add packages/db
git commit -m "feat(db): scrape-targets + competitor-links + repricing-rules modülleri"
```

---

## Task 5: Fetch katmanı (UA + headless yedeği)

**Files:**
- Create: `apps/web/src/lib/scraper/fetch.ts`

- [ ] **Step 1: `fetch.ts`**

`apps/web/src/lib/scraper/fetch.ts`:
```typescript
const UA: Record<string, string> = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  bingbot: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
};
export function userAgentFor(preset: string, custom: string | null | undefined): string {
  if (preset === "custom" && custom) return custom;
  return UA[preset] ?? UA.chrome;
}

/** HTTP GET → HTML. UA header, 15sn timeout. */
export async function fetchHtml(url: string, ua: string): Promise<{ ok: boolean; html?: string; error?: string }> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": ua, "Accept": "text/html" }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true, html: await res.text() };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** JS-render yedeği: Playwright kuruluysa kullanır, değilse null (v1'de opsiyonel). */
export async function fetchHtmlHeadless(url: string, ua: string): Promise<{ ok: boolean; html?: string; error?: string }> {
  try {
    const mod = await import("playwright").catch(() => null);
    if (!mod) return { ok: false, error: "headless-unavailable" };
    const browser = await mod.chromium.launch();
    try {
      const page = await browser.newPage({ userAgent: ua });
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
      return { ok: true, html: await page.content() };
    } finally { await browser.close(); }
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
```

- [ ] **Step 2: Typecheck + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "scraper/fetch" | head` (boş).
```bash
git add apps/web/src/lib/scraper/fetch.ts
git commit -m "feat(scraper): fetch katmanı (UA presetleri + opsiyonel Playwright yedeği)"
```

---

## Task 6: Motor — runScrapeTarget (fetch+extract+store+reprice)

**Files:**
- Create: `apps/web/src/lib/scraper/engine.ts`

Not: worker (tsx) `@/` alias'ını çözmez → relative import kullan.

- [ ] **Step 1: `engine.ts`**

`apps/web/src/lib/scraper/engine.ts`:
```typescript
import {
  getScrapeTarget, listLinksForTargetAdmin, recordObservation, setTargetHealth,
  listActiveRepricingRules, setMscReprice, getMasterStockCard, createNotification, type RepricingRuleRow,
} from "@velocity/db";
import { userAgentFor, fetchHtml, fetchHtmlHeadless } from "./fetch";
import { extract, type Selectors } from "./extract";
import { computeReprice } from "./reprice";
import { mscPricingOf } from "../msc/publishCore";
import { syncPublishedPricesFor } from "../msc/publishCore";

const selectorsOf = (t: NonNullable<Awaited<ReturnType<typeof getScrapeTarget>>>): Selectors => ({
  brandSel: t.brandSel, brandType: t.brandType, breadcrumbSel: t.breadcrumbSel, breadcrumbType: t.breadcrumbType,
  priceSel: t.priceSel, priceType: t.priceType, salePriceSel: t.salePriceSel, salePriceType: t.salePriceType,
  skuSel: t.skuSel, skuType: t.skuType, stockSel: t.stockSel, stockType: t.stockType,
});

/** Kural kapsamı MSC'ye uyuyor mu? */
function ruleMatches(r: RepricingRuleRow, msc: { brand: string | null; category: string | null }): boolean {
  if (r.scope === "all") return true;
  const v = (r.scopeValue ?? "").toLocaleLowerCase("tr");
  if (r.scope === "brand") return (msc.brand ?? "").toLocaleLowerCase("tr") === v;
  return (msc.category ?? "").toLocaleLowerCase("tr").includes(v);
}

/** Bir target'ın tüm linklerini çeker, kaydeder, repricing uygular. */
export async function runScrapeTarget(tenantId: string, targetId: string): Promise<{ scraped: number; repriced: number; failed: number }> {
  const t = await getScrapeTarget(tenantId, targetId);
  if (!t) return { scraped: 0, repriced: 0, failed: 0 };
  const ua = userAgentFor(t.uaPreset, t.uaCustom);
  const sels = selectorsOf(t);
  const links = (await listLinksForTargetAdmin(targetId)).filter((l) => l.tenantId === tenantId);
  const rules = await listActiveRepricingRules(tenantId);

  let scraped = 0, repriced = 0, failed = 0;
  const bestByMsc = new Map<string, number>(); // msc → en düşük etkin rakip fiyatı

  for (const l of links) {
    let res = await fetchHtml(l.url, ua);
    let data = res.ok && res.html ? extract(res.html, sels) : null;
    // Fiyat gelmediyse headless yedeği dene.
    if ((!data || data.price == null) ) {
      const hd = await fetchHtmlHeadless(l.url, ua);
      if (hd.ok && hd.html) { res = hd; data = extract(hd.html, sels); }
    }
    if (!res.ok || !data || data.price == null) {
      failed++; await recordObservation(tenantId, l.id, { price: null, salePrice: null, stock: null, brand: null, category: null, sku: null, error: res.error ?? "fiyat yakalanamadı" });
      continue;
    }
    scraped++;
    await recordObservation(tenantId, l.id, data);
    const eff = data.salePrice != null && data.salePrice > 0 ? data.salePrice : data.price;
    const prev = bestByMsc.get(l.mscId);
    if (prev == null || eff < prev) bestByMsc.set(l.mscId, eff);
  }

  // Repricing: her MSC için en düşük rakip + eşleşen ilk aktif kural.
  for (const [mscId, comp] of bestByMsc) {
    const msc = await getMasterStockCard(tenantId, mscId);
    if (!msc) continue;
    const rule = rules.find((r) => ruleMatches(r, msc));
    if (!rule) continue;
    const pricing = mscPricingOf(msc);
    const newPrice = computeReprice({
      competitorEffective: comp, netCostTRY: pricing.netCostTRY, currentSalePrice: pricing.saleExVatTRY,
      effectType: rule.effectType, effectValue: parseFloat(rule.effectValue) || 0, minMarginPct: parseFloat(rule.minMarginPct) || 0,
    });
    await setMscReprice(tenantId, mscId, newPrice, newPrice != null ? rule.id : null);
    if (newPrice != null) { repriced++; await syncPublishedPricesFor(tenantId, mscId); }
  }

  await setTargetHealth(tenantId, targetId, failed > 0 && scraped === 0 ? "failing" : "ok");
  if (failed > 0) await createNotification(tenantId, { level: "warning", source: "system", title: `Rakip çekimi: ${failed} link başarısız — ${t.name}`, body: "Selector'lar veya erişim kontrol edilmeli. Rakip Fiyat Takibi." });
  return { scraped, repriced, failed };
}
```
Not: `mscPricingOf` reprice-suz normal fiyatı verir (override, publishCore fiyat yolunda uygulanır — Task 7). `computeReprice`'a `currentSalePrice` olarak normal `saleExVatTRY` geçer.

- [ ] **Step 2: Typecheck + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "scraper/engine" | head` (boş).
```bash
git add apps/web/src/lib/scraper/engine.ts
git commit -m "feat(scraper): runScrapeTarget motoru (fetch+extract+kayıt+repricing)"
```

---

## Task 7: publishCore reprice override

**Files:**
- Modify: `apps/web/src/lib/msc/publishCore.ts`

- [ ] **Step 1: `channelExVatPrice`/`channelExVatPriceSrc` reprice override kullansın**

`publishCore.ts` içinde, `channelExVatPrice` fonksiyonunu şununla değiştir:
```typescript
/** Bir kanala giden KDV-hariç fiyat: reprice override (varsa & tabanı geçiyorsa) veya baz fiyat + kurallar. */
export function channelExVatPrice(msc: MscRow, rules: PrRule[], channelId: string): number {
  return channelExVatPriceSrc(msc, rules, channelId, null);
}
```
Ve `channelExVatPriceSrc` fonksiyonunu şununla değiştir:
```typescript
export function channelExVatPriceSrc(msc: MscRow, rules: PrRule[], channelId: string, src: Source | null): number {
  const reprice = parseFloat(msc.repricePrice ?? "") || 0;
  const base = reprice > 0 ? reprice : mscPricingOf(msc, src).saleExVatTRY;
  return applyPricingRules(base, prCtx(msc), rules, channelId).finalExVat;
}
```
Not: `MscRow`'da `repricePrice` alanı var (Task 1). Reprice zaten marj tabanı korunarak hesaplandığı için burada ek kontrol gerekmez.

- [ ] **Step 2: Typecheck + testler + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "publishCore" | head` (boş).
Run: `pnpm --filter @velocity/web exec vitest run src/lib/msc/activeSource.test.ts` (12 test hâlâ geçmeli).
```bash
git add apps/web/src/lib/msc/publishCore.ts
git commit -m "feat(msc): reprice override'ı publishCore fiyat yoluna ekle"
```

---

## Task 8: Worker — scrape kuyruğu + cron

**Files:**
- Create: `apps/web/src/lib/scraper/queue.ts`
- Modify: `apps/web/worker/index.ts`

- [ ] **Step 1: `queue.ts`**

`apps/web/src/lib/scraper/queue.ts`:
```typescript
import { Queue } from "bullmq";
import { connection } from "../feeds/queue";

export interface ScrapeJob { tenantId: string; targetId: string; trigger: "manual" | "scheduled" }
export const SCRAPE_QUEUE = "scrape-runs";
export const scrapeQueue = new Queue<ScrapeJob>(SCRAPE_QUEUE, { connection });

export async function enqueueScrape(job: ScrapeJob): Promise<{ queued: boolean }> {
  await scrapeQueue.add("run", job, { removeOnComplete: 50, removeOnFail: 50 });
  return { queued: true };
}
```

- [ ] **Step 2: Worker'a scrape Worker + scheduler ekle**

`apps/web/worker/index.ts`:
- Import ekle:
```typescript
import { listScheduledTargets } from "@velocity/db";
import { SCRAPE_QUEUE, enqueueScrape, type ScrapeJob } from "../src/lib/feeds/../scraper/queue";
import { runScrapeTarget } from "../src/lib/scraper/engine";
import { Worker } from "bullmq";
```
(Worker zaten import'lu olabilir; değilse ekle. `../src/lib/scraper/queue` yolunu kullan.)
- Feed Worker tanımının hemen ardından ekle:
```typescript
const scrapeWorker = new Worker<ScrapeJob>(SCRAPE_QUEUE, async (job) => {
  const { tenantId, targetId } = job.data;
  try { const r = await runScrapeTarget(tenantId, targetId); console.log(`[scrape] ${targetId} tamam`, r); }
  catch (e) { console.error(`[scrape] ${targetId} hata`, (e as Error).message); }
}, { connection, concurrency: 2 });
scrapeWorker.on("error", (e) => console.error("[scrape-worker] error", e.message));
```
- Cron scheduler döngüsünde (feed'lerin `listScheduledFeeds` ile tarandığı yerde), aynı `nextAfter` mantığıyla target'ları da tara:
```typescript
    for (const t of await listScheduledTargets()) {
      if (!t.cron || t.cron === "manual") continue;
      const next = nextAfter(t.cron, from);
      if (next && next.getTime() <= now.getTime() + 1000) await enqueueScrape({ tenantId: t.tenantId, targetId: t.id, trigger: "scheduled" });
    }
```
(Bu bloğu, mevcut feed scheduler döngüsündeki `for (const f of feeds)` bloğunun hemen ardına, aynı `from/now` değişkenleri kapsamındayken ekle.)

- [ ] **Step 3: Typecheck + commit + worker restart**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "worker/index|scraper/queue" | head` (boş).
```bash
git add apps/web/src/lib/scraper/queue.ts apps/web/worker/index.ts
git commit -m "feat(scraper): worker scrape kuyruğu + cron zamanlayıcı"
docker compose restart worker && sleep 5 && docker compose logs --tail 3 worker
```
Expected: `[feed-worker] dinliyor` (import hatası yok).

---

## Task 9: Rakip Fiyat Takibi sayfası (targets + rules) + nav

**Files:**
- Create: `apps/web/src/app/(with-layout)/pricing-rules/competitors/actions.ts`, `Targets.tsx`, `page.tsx`
- Modify: `apps/web/src/components/layout/nav-data.ts`

- [ ] **Step 1: `actions.ts`**

`apps/web/src/app/(with-layout)/pricing-rules/competitors/actions.ts`:
```typescript
"use server";
import {
  listScrapeTargets, createScrapeTarget, updateScrapeTarget, deleteScrapeTarget,
  listRepricingRules, createRepricingRule, updateRepricingRule, deleteRepricingRule,
  type ScrapeTargetRow, type ScrapeTargetInput, type RepricingRuleRow, type RepricingRuleInput,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { enqueueScrape } from "@/lib/scraper/queue";

export async function getTargets(): Promise<ScrapeTargetRow[]> { const t = await currentTenantId(); return t ? listScrapeTargets(t) : []; }
export async function saveTarget(id: string | null, input: ScrapeTargetInput & { name: string }): Promise<{ ok: boolean; error?: string }> {
  const t = await currentTenantId(); if (!t) return { ok: false, error: "Oturum yok." };
  if (id) await updateScrapeTarget(t, id, input); else await createScrapeTarget(t, input); return { ok: true };
}
export async function removeTarget(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteScrapeTarget(t, id); return { ok: true }; }
export async function runTargetNow(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await enqueueScrape({ tenantId: t, targetId: id, trigger: "manual" }); return { ok: true }; }

export async function getRules(): Promise<RepricingRuleRow[]> { const t = await currentTenantId(); return t ? listRepricingRules(t) : []; }
export async function saveRule(id: string | null, input: RepricingRuleInput & { name: string }): Promise<{ ok: boolean }> {
  const t = await currentTenantId(); if (!t) return { ok: false };
  if (id) await updateRepricingRule(t, id, input); else await createRepricingRule(t, input); return { ok: true };
}
export async function removeRule(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteRepricingRule(t, id); return { ok: true }; }
```

- [ ] **Step 2: `Targets.tsx` (istemci) — grid + modal form**

`apps/web/src/app/(with-layout)/pricing-rules/competitors/Targets.tsx`:
```typescript
"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Play, Trash2, Pencil } from "lucide-react";
import type { ScrapeTargetRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { getTargets, saveTarget, removeTarget, runTargetNow } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";
const FIELDS: { key: string; label: string }[] = [
  { key: "brand", label: "Marka" }, { key: "breadcrumb", label: "Kategori (breadcrumb)" }, { key: "price", label: "Fiyat" },
  { key: "salePrice", label: "İndirimli Fiyat" }, { key: "sku", label: "SKU" }, { key: "stock", label: "Stok" },
];

export function Targets() {
  const [rows, setRows] = React.useState<ScrapeTargetRow[] | null>(null);
  const [edit, setEdit] = React.useState<ScrapeTargetRow | null | "new">(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const load = React.useCallback(async () => setRows(await getTargets()), []);
  React.useEffect(() => { load(); }, [load]);

  const act = async (k: string, fn: () => Promise<{ ok: boolean }>, ok: string) => {
    setBusy(k); const r = await fn(); setBusy(null);
    if (r.ok) { toast.success(ok); load(); } else toast.error("İşlem başarısız");
  };

  if (rows === null) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button size="sm" onClick={() => setEdit("new")}><Plus className="size-4" /> Rakip Site Ekle</Button></div>
      {rows.length === 0 ? <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Henüz rakip site yok.</p> : (
        <div className="divide-y rounded-lg border">
          {rows.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2"><span className="font-medium">{t.name}</span>
                  {t.health === "failing" && <Badge variant="destructive">Sorunlu</Badge>}
                  <Badge variant="secondary">{t.uaPreset}</Badge></div>
                <div className="truncate text-xs text-muted-foreground">{t.baseUrl} · {t.cron === "manual" ? "manuel" : t.cron}{t.lastRunAt ? ` · son: ${new Date(t.lastRunAt).toLocaleString("tr-TR")}` : ""}</div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act(t.id, () => runTargetNow(t.id), "Çekim kuyruğa alındı")}><Play className="size-4" /></Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(t)}><Pencil className="size-4" /></Button>
                <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act(t.id, () => removeTarget(t.id), "Silindi")}><Trash2 className="size-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title={edit === "new" ? "Rakip Site Ekle" : "Rakip Site Düzenle"} className="max-w-2xl">
        {edit !== null && <TargetForm row={edit === "new" ? null : edit} onDone={() => { setEdit(null); load(); }} />}
      </Modal>
    </div>
  );
}

function TargetForm({ row, onDone }: { row: ScrapeTargetRow | null; onDone: () => void }) {
  const [f, setF] = React.useState<Record<string, string>>(() => {
    const base: Record<string, string> = { name: row?.name ?? "", baseUrl: row?.baseUrl ?? "", uaPreset: row?.uaPreset ?? "chrome", uaCustom: row?.uaCustom ?? "", cron: row?.cron ?? "manual", scheduleActive: row?.scheduleActive ? "1" : "" };
    for (const x of FIELDS) { base[`${x.key}Sel`] = (row as unknown as Record<string, string>)?.[`${x.key}Sel`] ?? ""; base[`${x.key}Type`] = (row as unknown as Record<string, string>)?.[`${x.key}Type`] ?? "css"; }
    return base;
  });
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const [saving, setSaving] = React.useState(false);
  const submit = async () => {
    if (!f.name.trim()) { toast.error("Ad gerekli"); return; }
    setSaving(true);
    const input = {
      name: f.name.trim(), baseUrl: f.baseUrl.trim(), uaPreset: f.uaPreset as "chrome", uaCustom: f.uaCustom || null,
      cron: f.cron || "manual", scheduleActive: !!f.scheduleActive,
      ...Object.fromEntries(FIELDS.flatMap((x) => [[`${x.key}Sel`, f[`${x.key}Sel`] || null], [`${x.key}Type`, f[`${x.key}Type`]]])),
    } as Parameters<typeof saveTarget>[1];
    const r = await saveTarget(row?.id ?? null, input);
    setSaving(false);
    if (r.ok) { toast.success("Kaydedildi"); onDone(); } else toast.error(r.error ?? "Kaydedilemedi");
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Ad *</Label><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Base URL</Label><Input value={f.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} placeholder="https://rakip.com" /></div>
        <div className="space-y-1.5"><Label>User-Agent</Label>
          <select className={sel} value={f.uaPreset} onChange={(e) => set("uaPreset", e.target.value)}>
            <option value="chrome">Chrome (masaüstü)</option><option value="googlebot">Googlebot</option><option value="bingbot">Bingbot</option><option value="custom">Özel</option>
          </select></div>
        {f.uaPreset === "custom" && <div className="space-y-1.5"><Label>Özel UA</Label><Input value={f.uaCustom} onChange={(e) => set("uaCustom", e.target.value)} /></div>}
        <div className="space-y-1.5"><Label>Cron (manuel için &quot;manual&quot;)</Label><Input value={f.cron} onChange={(e) => set("cron", e.target.value)} placeholder="0 */6 * * *" /></div>
        <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.scheduleActive} onChange={(e) => set("scheduleActive", e.target.checked ? "1" : "")} className="size-4" /> Zamanlama aktif</label></div>
      </div>
      <div className="rounded-lg border p-3">
        <p className="mb-2 text-sm font-medium">Selector'lar (CSS veya XPath)</p>
        <div className="grid gap-2">
          {FIELDS.map((x) => (
            <div key={x.key} className="grid grid-cols-[130px_1fr_90px] items-center gap-2">
              <Label className="text-xs">{x.label}</Label>
              <Input value={f[`${x.key}Sel`]} onChange={(e) => set(`${x.key}Sel`, e.target.value)} placeholder=".price / //span[@class]" className="h-8" />
              <select className={sel + " h-8"} value={f[`${x.key}Type`]} onChange={(e) => set(`${x.key}Type`, e.target.value)}><option value="css">CSS</option><option value="xpath">XPath</option></select>
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={onDone}>Vazgeç</Button><Button disabled={saving} onClick={submit}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button></div>
    </div>
  );
}
```
Not: `toast` importu dosyada var. Repricing kuralları UI'ı aynı sayfada ikinci bir sekme/kart olarak Task 10'da eklenir.

- [ ] **Step 3: `page.tsx`**

`apps/web/src/app/(with-layout)/pricing-rules/competitors/page.tsx`:
```typescript
import PageHeader from "@/components/layout/PageHeader";
import { Targets } from "./Targets";

export const dynamic = "force-dynamic";

export default function CompetitorsPage() {
  return (
    <div>
      <PageHeader title="Rakip Fiyat Takibi" parent="Fiyat Kuralları" parentHref="/pricing-rules" />
      <p className="mb-4 text-sm text-muted-foreground">Rakip siteleri selector'larıyla tanımlayın; ürün detayındaki &quot;Rakip Fiyatları&quot; sekmesinden link ekleyin. Repricing kuralları rakip fiyatına göre satış fiyatınızı marj tabanı korunarak günceller.</p>
      <Targets />
    </div>
  );
}
```

- [ ] **Step 4: Nav**

`apps/web/src/components/layout/nav-data.ts` — "Birleştirme Önerileri" satırının altına ekle (icon import'u varsa kullan, yoksa `Radar` ekle):
```typescript
      { label: "Rakip Fiyat Takibi", href: "/pricing-rules/competitors", icon: Radar },
```
`Radar`'ı lucide import listesine ekle.

- [ ] **Step 5: Typecheck + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "competitors|nav-data" | head` (boş).
```bash
git add "apps/web/src/app/(with-layout)/pricing-rules/competitors" apps/web/src/components/layout/nav-data.ts
git commit -m "feat(scraper): Rakip Fiyat Takibi sayfası (target grid + selector formu) + nav"
```

---

## Task 10: Repricing kuralları UI (aynı sayfada)

**Files:**
- Create: `apps/web/src/app/(with-layout)/pricing-rules/competitors/Rules.tsx`
- Modify: `apps/web/src/app/(with-layout)/pricing-rules/competitors/page.tsx`

- [ ] **Step 1: `Rules.tsx`**

`apps/web/src/app/(with-layout)/pricing-rules/competitors/Rules.tsx`:
```typescript
"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Trash2 } from "lucide-react";
import type { RepricingRuleRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { getRules, saveRule, removeRule } from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";

export function Rules() {
  const [rows, setRows] = React.useState<RepricingRuleRow[] | null>(null);
  const [edit, setEdit] = React.useState<RepricingRuleRow | null | "new">(null);
  const load = React.useCallback(async () => setRows(await getRules()), []);
  React.useEffect(() => { load(); }, [load]);
  if (rows === null) return <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Repricing Kuralları</h3><Button size="sm" variant="outline" onClick={() => setEdit("new")}><Plus className="size-4" /> Kural</Button></div>
      {rows.length === 0 ? <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Kural yok.</p> : (
        <div className="divide-y rounded-lg border">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center justify-between p-3 text-sm">
              <div><span className="font-medium">{r.name}</span> <span className="text-muted-foreground">— {r.scope === "all" ? "tüm ürünler" : `${r.scope}: ${r.scopeValue}`} · rakip {r.effectType === "percent_below" ? `%${r.effectValue} altı` : `−${r.effectValue}₺`} · min marj %{r.minMarginPct}</span></div>
              <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setEdit(r)}>Düzenle</Button><Button size="sm" variant="ghost" onClick={async () => { await removeRule(r.id); load(); }}><Trash2 className="size-4" /></Button></div>
            </div>
          ))}
        </div>
      )}
      <Modal open={edit !== null} onClose={() => setEdit(null)} title="Repricing Kuralı" className="max-w-lg">
        {edit !== null && <RuleForm row={edit === "new" ? null : edit} onDone={() => { setEdit(null); load(); }} />}
      </Modal>
    </div>
  );
}

function RuleForm({ row, onDone }: { row: RepricingRuleRow | null; onDone: () => void }) {
  const [f, setF] = React.useState({
    name: row?.name ?? "", scope: row?.scope ?? "all", scopeValue: row?.scopeValue ?? "",
    effectType: row?.effectType ?? "percent_below", effectValue: row?.effectValue ?? "5", minMarginPct: row?.minMarginPct ?? "10", isActive: row?.isActive ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const submit = async () => {
    if (!f.name.trim()) { toast.error("Ad gerekli"); return; }
    const r = await saveRule(row?.id ?? null, { name: f.name.trim(), scope: f.scope as "all", scopeValue: f.scope === "all" ? null : f.scopeValue, effectType: f.effectType as "percent_below", effectValue: f.effectValue, minMarginPct: f.minMarginPct, isActive: f.isActive });
    if (r.ok) { toast.success("Kaydedildi"); onDone(); } else toast.error("Kaydedilemedi");
  };
  return (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Ad *</Label><Input value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Kapsam</Label><select className={sel} value={f.scope} onChange={(e) => set("scope", e.target.value as "all")}><option value="all">Tüm ürünler</option><option value="brand">Marka</option><option value="category">Kategori</option></select></div>
        {f.scope !== "all" && <div className="space-y-1.5"><Label>Değer</Label><Input value={f.scopeValue} onChange={(e) => set("scopeValue", e.target.value)} /></div>}
        <div className="space-y-1.5"><Label>Aksiyon</Label><select className={sel} value={f.effectType} onChange={(e) => set("effectType", e.target.value as "percent_below")}><option value="percent_below">Rakibin % altı</option><option value="fixed_below">Rakip − ₺</option></select></div>
        <div className="space-y-1.5"><Label>{f.effectType === "percent_below" ? "% değer" : "₺ değer"}</Label><Input type="number" step="0.01" value={f.effectValue} onChange={(e) => set("effectValue", e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Min. Marj %</Label><Input type="number" step="0.01" value={f.minMarginPct} onChange={(e) => set("minMarginPct", e.target.value)} /></div>
        <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} className="size-4" /> Aktif</label></div>
      </div>
      <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={onDone}>Vazgeç</Button><Button onClick={submit}>Kaydet</Button></div>
    </div>
  );
}
```

- [ ] **Step 2: page'e ekle**

`page.tsx` içinde `<Targets />` altına: import `import { Rules } from "./Rules";` ve `<div className="mt-8"><Rules /></div>`.

- [ ] **Step 3: Typecheck + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "competitors/Rules" | head` (boş).
```bash
git add "apps/web/src/app/(with-layout)/pricing-rules/competitors"
git commit -m "feat(scraper): repricing kuralları UI"
```

---

## Task 11: Ürün detayı — "Rakip Fiyatları" tabı

**Files:**
- Create: `apps/web/src/app/(with-layout)/msc/[id]/competitorActions.ts`, `CompetitorTab.tsx`
- Modify: `apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx`

- [ ] **Step 1: `competitorActions.ts`**

`apps/web/src/app/(with-layout)/msc/[id]/competitorActions.ts`:
```typescript
"use server";
import { listLinksForMsc, addCompetitorLink, deleteCompetitorLink, listObservations, listScrapeTargets, type CompetitorLinkRow } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export async function getLinks(mscId: string): Promise<{ links: CompetitorLinkRow[]; targets: { id: string; name: string }[] }> {
  const t = await currentTenantId(); if (!t) return { links: [], targets: [] };
  const [links, targets] = await Promise.all([listLinksForMsc(t, mscId), listScrapeTargets(t)]);
  return { links, targets: targets.map((x) => ({ id: x.id, name: x.name })) };
}
export async function addLink(mscId: string, targetId: string, url: string): Promise<{ ok: boolean }> {
  const t = await currentTenantId(); if (!t || !targetId || !url.trim()) return { ok: false };
  await addCompetitorLink(t, { mscId, targetId, url: url.trim() }); return { ok: true };
}
export async function removeLink(id: string): Promise<{ ok: boolean }> { const t = await currentTenantId(); if (!t) return { ok: false }; await deleteCompetitorLink(t, id); return { ok: true }; }
export async function getHistory(linkId: string): Promise<{ price: number; at: string }[]> {
  const t = await currentTenantId(); if (!t) return [];
  const obs = await listObservations(t, linkId, 30);
  return obs.map((o) => ({ price: parseFloat((o.salePrice ?? o.price) ?? "0") || 0, at: o.scrapedAt.toISOString() })).reverse();
}
```

- [ ] **Step 2: `CompetitorTab.tsx`**

`apps/web/src/app/(with-layout)/msc/[id]/CompetitorTab.tsx`:
```typescript
"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, ExternalLink } from "lucide-react";
import type { CompetitorLinkRow } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtTRY } from "@/lib/msc/pricing";
import { getLinks, addLink, removeLink } from "./competitorActions";

const sel = "h-9 rounded-md border border-input bg-transparent px-3 text-sm";

export function CompetitorTab({ mscId }: { mscId: string }) {
  const [data, setData] = React.useState<{ links: CompetitorLinkRow[]; targets: { id: string; name: string }[] } | null>(null);
  const [url, setUrl] = React.useState(""); const [target, setTarget] = React.useState(""); const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => { const d = await getLinks(mscId); setData(d); if (d.targets[0] && !target) setTarget(d.targets[0].id); }, [mscId, target]);
  React.useEffect(() => { load(); }, [load]);

  if (!data) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  if (data.targets.length === 0) return <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">Önce Fiyat Kuralları → Rakip Fiyat Takibi&apos;nden bir rakip site tanımlayın.</p>;

  const add = async () => {
    if (!url.trim()) return; setBusy(true);
    const r = await addLink(mscId, target, url); setBusy(false);
    if (r.ok) { setUrl(""); toast.success("Link eklendi"); load(); } else toast.error("Eklenemedi");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <select className={sel} value={target} onChange={(e) => setTarget(e.target.value)}>{data.targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Rakip ürün URL'si" className="min-w-[240px] flex-1" />
        <Button disabled={busy} onClick={add}><Plus className="size-4" /> Ekle</Button>
      </div>
      {data.links.length === 0 ? <p className="text-sm text-muted-foreground">Henüz rakip link yok.</p> : (
        <div className="divide-y rounded-lg border">
          {data.links.map((l) => {
            const eff = parseFloat((l.lastSalePrice ?? l.lastPrice) ?? "") || 0;
            return (
              <div key={l.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0">
                  <a href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 truncate font-medium hover:underline">{l.url} <ExternalLink className="size-3 shrink-0" /></a>
                  <div className="text-xs text-muted-foreground">{l.lastScrapedAt ? `Son: ${eff > 0 ? fmtTRY(eff) : "—"} · stok ${l.lastStock ?? "?"} · ${new Date(l.lastScrapedAt).toLocaleString("tr-TR")}` : "Henüz çekilmedi"}{l.lastError ? ` · hata: ${l.lastError}` : ""}</div>
                </div>
                <Button size="sm" variant="ghost" onClick={async () => { await removeLink(l.id); load(); }}><Trash2 className="size-4" /></Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
```
Not: Fiyat geçmişi grafiği v1'de "son fiyat + zaman" satırıyla veriliyor; grafik (getHistory ile) sonraki iyileştirme.

- [ ] **Step 3: MscEditForm'a tab**

`MscEditForm.tsx`:
- Import: `import { CompetitorTab } from "./CompetitorTab";`
- TabsList'te `<TabsTrigger value="kaynaklar">Tedarikçi Kaynakları</TabsTrigger>` altına: `<TabsTrigger value="rakip">Rakip Fiyatları</TabsTrigger>`
- `kaynaklar` TabsContent'inin altına:
```tsx
          <TabsContent value="rakip" className="pt-4">
            <CompetitorTab mscId={msc.id} />
          </TabsContent>
```
- Save butonu gizleme koşuluna `tab !== "rakip"` ekle.

- [ ] **Step 4: Typecheck + commit**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "CompetitorTab|competitorActions|MscEditForm" | grep -viE "foreign|ChannelType|DataGrid" | head` (boş).
```bash
git add "apps/web/src/app/(with-layout)/msc/[id]/CompetitorTab.tsx" "apps/web/src/app/(with-layout)/msc/[id]/competitorActions.ts" "apps/web/src/app/(with-layout)/msc/[id]/MscEditForm.tsx"
git commit -m "feat(scraper): ürün detayında Rakip Fiyatları tabı (link + son fiyat)"
```

---

## Task 12: Uçtan uca doğrulama + hafıza

- [ ] **Step 1: Tam typecheck (regresyon)**

Run: `pnpm --filter @velocity/web exec tsc --noEmit 2>&1 | grep -iE "scraper|competitor|reprice|publishCore" | head` — özellik dosyalarında yeni hata olmamalı.
Run: `pnpm --filter @velocity/web exec vitest run src/lib/scraper` — extract + reprice testleri geçmeli.

- [ ] **Step 2: Manuel duman testi (dev)**

- Rakip Fiyat Takibi → site ekle (base URL + fiyat selector'ı), "Şimdi Çek" → worker logunda `[scrape] … tamam`.
- Ürün detayı → Rakip Fiyatları → link ekle → çek → son fiyat görünür.
- Repricing kuralı ekle (rakip %5 altı, min marj %10) → çekimde reprice uygulanır, MSC.reprice_price dolar, senkron tetiklenir.

- [ ] **Step 3: Hafıza notu**

`channels-woocommerce` veya yeni bir hafıza dosyasına: scraper alt sistemi (tablolar, extract/reprice saf fonksiyonlar, worker kuyruğu, reprice override publishCore'da, v1 dışı: URL keşfi/proxy/grafik).

---

## Self-Review

**Spec kapsamı:** motor (Task 5-6), UA (Task 5), selector site-başına (Task 1,9), elle link (Task 11), otomatik repricing + marj tabanı (Task 3,6,7), fiyat geçmişi (Task 4,11), UI (Task 9-11), hata yönetimi (Task 6), menü (Task 9), publishCore bağlanış (Task 7). ✓
**Tip tutarlılığı:** `Selectors`/`Extracted` (Task 2) → engine (Task 6); `RepriceInput`/`computeReprice` (Task 3) → engine (Task 6); DB tipleri `$inferSelect` türetildi. ✓
**Placeholder:** yok — her task tam kod.
**Not (bilinçli v1 sadeleştirme):** fiyat geçmişi grafiği yerine "son fiyat" satırı (getHistory hazır, grafik follow-up); Playwright yedeği kuruluysa çalışır, değilse HTTP ile yetinir.
