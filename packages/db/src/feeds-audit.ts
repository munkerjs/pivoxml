import { and, eq, isNotNull, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { parseFeedPrice, detectNumberFormat, resolveNumberFormat, normalizeCurrency, type NumberFormat } from "./feeds-pipeline";
import { propagateFeedToMscs } from "./msc";
import { markPublicationsPendingSync } from "./msc-publications";

/** tx.execute sonucunu satır dizisine normalize eder (postgres-js: dizi; drizzle: {rows}). */
const rowsOf = (r: unknown): Record<string, unknown>[] =>
  ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as Record<string, unknown>[];

const asFmt = (v: unknown): NumberFormat => (v === "comma" || v === "dot" || v === "auto" ? v : "auto");

/**
 * INGEST için ürün-bazlı sayı biçimi override haritası (matchValue → biçim). Yalnız override'ı olan
 * (number_format IS NOT NULL) ürünler; genelde çok az satır. runEngine bunu evaluateProduct'a geçirir →
 * kullanıcının Fiyat Denetimi'nde tek ürüne verdiği biçim, feed yeniden çalışsa bile korunur.
 */
export async function getFeedProductFormatOverrides(tenantId: string, feedId: string): Promise<Record<string, string>> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ matchValue: schema.feedProducts.matchValue, numberFormat: schema.feedProducts.numberFormat })
      .from(schema.feedProducts)
      .where(and(eq(schema.feedProducts.feedId, feedId), isNotNull(schema.feedProducts.numberFormat)));
    const out: Record<string, string> = {};
    for (const r of rows) if (r.numberFormat) out[r.matchValue] = r.numberFormat;
    return out;
  });
}

export interface AuditCurrencyRow {
  currency: string;            // DB'de saklanan ham para birimi ("TL","USD",…; boş = null)
  normalized: string;          // normalize (TRY/USD/EUR/GBP)
  count: number;
  median: number | null;       // bu para biriminin parse edilmiş fiyat medyanı
  currentFormat: NumberFormat; // şu an uygulanan biçim (feed default + para-birimi override)
  suggestedFormat: NumberFormat;
  mismatch: boolean;           // öneri current'tan farklı (tüm para birimi yanlış olabilir)
  samples: { raw: string; current: string | null; suggested: string | null }[];
  hasRaw: boolean;             // price_raw dolu mu (feed yeni sürümle çalıştı mı)
}
export interface AuditFlaggedRow {
  id: string; matchValue: string; name: string | null; sku: string | null;
  currency: string | null; priceRaw: string | null;
  currentPrice: string | null; currentFormat: NumberFormat;
  suggestedFormat: NumberFormat; suggestedPrice: string | null;
  override: NumberFormat | null;
  reason: "magnitude" | "format_mismatch";
}
export interface FeedPriceAudit {
  perCurrency: AuditCurrencyRow[];
  flagged: AuditFlaggedRow[];
  flaggedCapped: boolean;
  hasRawData: boolean;
  totalProducts: number;
}

const MAGNITUDE_K = 50;      // medyandan ±50× sapan = şüpheli
const FLAG_PER_CURRENCY = 30; // her para birimi kendi kotasını alır (kalabalık para birimi diğerlerini aç bırakmasın)
const FLAG_TOTAL = 150;       // toplam üst sınır

/**
 * Feed'in fiyatlarını denetler: (1) para birimi başına medyan + price_raw'dan biçim tahmini (tüm para birimi
 * yanlış-format ise TEK sinyal budur — hepsi 1000× kayınca kendi medyanına göre "aykırı" görünmezler);
 * (2) medyandan büyüklükçe sapan (±50×) tekil ürünler. price_raw yoksa (feed henüz yeni sürümle çalışmadı)
 * biçim tahmini boş kalır; büyüklük sapması yine çalışır.
 */
export async function auditFeedPrices(tenantId: string, feedId: string): Promise<FeedPriceAudit> {
  return withTenant(tenantId, async (tx) => {
    const feed = await tx.query.supplierFeeds.findFirst({ where: eq(schema.supplierFeeds.id, feedId) });
    const empty: FeedPriceAudit = { perCurrency: [], flagged: [], flaggedCapped: false, hasRawData: false, totalProducts: 0 };
    if (!feed) return empty;
    const feedDefault = asFmt((feed as { numberFormat?: string }).numberFormat);
    const byCurrency = ((feed as { numberFormatByCurrency?: Record<string, string> }).numberFormatByCurrency) ?? {};
    const fallback = (feed as { fallbackCurrency?: string }).fallbackCurrency ?? "TRY";

    const agg = rowsOf(await tx.execute(sql`
      SELECT currency, count(*)::int AS cnt,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY price) AS median,
             count(price_raw)::int AS raw_cnt
      FROM feed_products
      WHERE feed_id = ${feedId}::uuid AND removed_at IS NULL AND price IS NOT NULL
      GROUP BY currency ORDER BY cnt DESC`));

    const perCurrency: AuditCurrencyRow[] = [];
    let hasRawData = false, totalProducts = 0;
    for (const a of agg) {
      const currency = (a.currency as string | null) ?? "";
      const cnt = Number(a.cnt); totalProducts += cnt;
      const rawCnt = Number(a.raw_cnt); if (rawCnt > 0) hasRawData = true;
      const median = a.median != null ? Number(a.median) : null;
      const norm = normalizeCurrency(currency || fallback);
      const currentFormat = resolveNumberFormat(norm, feedDefault, byCurrency);
      const samp = rowsOf(await tx.execute(sql`
        SELECT price_raw, vat::text AS vat FROM feed_products
        WHERE feed_id = ${feedId}::uuid AND removed_at IS NULL AND price_raw IS NOT NULL
          AND currency IS NOT DISTINCT FROM ${currency || null}
        LIMIT 80`)).filter((r) => r.price_raw != null);
      const rawSamples = samp.map(r => String(r.price_raw));
      const suggestedFormat = detectNumberFormat(rawSamples);
      const samples = samp.slice(0, 6).map((r) => ({
        raw: String(r.price_raw),
        current: parseFeedPrice(String(r.price_raw), r.vat as string | null, currentFormat, feed.pricesIncludeVat, true).price,
        suggested: parseFeedPrice(String(r.price_raw), r.vat as string | null, suggestedFormat, feed.pricesIncludeVat, true).price,
      }));
      perCurrency.push({
        currency, normalized: norm, count: cnt, median, currentFormat, suggestedFormat,
        // ÖNERİ YALNIZ mevcut biçim AÇIKÇA (comma/dot) yanlış ayarlıysa. currentFormat="auto" iken ASLA öneri
        // gösterme: "auto", tek-ayraçlı 3-haneli belirsiz değerleri ("25,555"=25555 vs "199,90"=199.90) doğru
        // çözer; comma/dot'a zorlamak bunları 1000× bozabilir (belirsizlik zaten deterministik çözülemez).
        mismatch: currentFormat !== "auto" && suggestedFormat !== "auto" && suggestedFormat !== currentFormat,
        samples, hasRaw: rawCnt > 0,
      });
    }

    // Büyüklük sapan tekil ürünler (para birimi BAŞINA kendi kotası). Sıralama SAPMAYA göre (yalnız yüksek fiyat
    // değil) → aşağı-sapan (1000× KÜÇÜK = tehlikeli underpricing) ürünler de listelenir; ORDER BY price DESC
    // bunları gizliyordu. Her para birimi kendi FLAG_PER_CURRENCY kotasını alır → kalabalık para birimi diğerlerini
    // aç bırakmaz.
    const flagged: AuditFlaggedRow[] = [];
    let flaggedCapped = false;
    for (const c of perCurrency) {
      if (flagged.length >= FLAG_TOTAL) { flaggedCapped = true; break; }
      if (c.median == null || c.median <= 0) continue;
      // Medyanı SQL içinde CTE ile hesapla (float8). JS'ten parametre olarak geçmek "invalid input syntax for
      // integer: 45.715" hatası veriyordu: NULLIF(param, 0)'daki 0 tamsayı literali param'ı int çıkarsatıyordu.
      const cur = c.currency || null;
      const out = rowsOf(await tx.execute(sql`
        WITH med AS (
          SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY price) AS m
          FROM feed_products
          WHERE feed_id = ${feedId}::uuid AND removed_at IS NULL AND price IS NOT NULL
            AND currency IS NOT DISTINCT FROM ${cur}
        )
        SELECT p.id, p.match_value, p.name, p.sku, p.currency, p.price::text AS price, p.price_raw, p.vat::text AS vat, p.number_format
        FROM feed_products p, med
        WHERE p.feed_id = ${feedId}::uuid AND p.removed_at IS NULL AND p.price IS NOT NULL
          AND p.currency IS NOT DISTINCT FROM ${cur}
          AND med.m > 0
          AND (p.price > med.m * ${MAGNITUDE_K} OR p.price < med.m / ${MAGNITUDE_K})
        ORDER BY GREATEST(p.price / NULLIF(med.m, 0), med.m / NULLIF(p.price, 0)) DESC
        LIMIT ${FLAG_PER_CURRENCY}`));
      if (out.length >= FLAG_PER_CURRENCY) flaggedCapped = true;
      for (const o of out) {
        if (flagged.length >= FLAG_TOTAL) { flaggedCapped = true; break; }
        const raw = o.price_raw ? String(o.price_raw) : null;
        const detected = raw ? detectNumberFormat([raw]) : "auto";
        const suggestedFormat = detected !== "auto" ? detected : c.suggestedFormat;
        flagged.push({
          id: String(o.id), matchValue: String(o.match_value),
          name: (o.name as string) ?? null, sku: (o.sku as string) ?? null,
          currency: (o.currency as string) ?? null, priceRaw: raw,
          currentPrice: o.price != null ? String(o.price) : null, currentFormat: c.currentFormat,
          suggestedFormat, suggestedPrice: raw ? parseFeedPrice(raw, o.vat as string | null, suggestedFormat, feed.pricesIncludeVat, true).price : null,
          override: (o.number_format as NumberFormat) ?? null,
          reason: raw && detected !== "auto" && detected !== c.currentFormat ? "format_mismatch" : "magnitude",
        });
      }
    }

    return { perCurrency, flagged, flaggedCapped, hasRawData, totalProducts };
  });
}

/** Feed'de PARA BİRİMİ bazlı biçim override'ı ayarlar/siler. format="auto" ise anahtarı kaldırır (feed default'a döner).
 *  ATOMİK: jsonb tek SQL cümlesinde (satır kilidi altında) merge/delete edilir → eşzamanlı iki para-birimi düzenlemesi
 *  birbirinin override'ını EZMEZ (oku-değiştir-yaz lost-update yok). */
export async function setFeedFormatByCurrency(tenantId: string, feedId: string, normalizedCurrency: string, format: NumberFormat): Promise<Record<string, string>> {
  const key = normalizeCurrency(normalizedCurrency);
  return withTenant(tenantId, async (tx) => {
    const expr = format === "auto"
      ? sql`COALESCE(number_format_by_currency, '{}'::jsonb) - ${key}::text`
      : sql`COALESCE(number_format_by_currency, '{}'::jsonb) || jsonb_build_object(${key}::text, ${format}::text)`;
    const res = rowsOf(await tx.execute(sql`
      UPDATE supplier_feeds SET number_format_by_currency = ${expr}, updated_at = now()
      WHERE id = ${feedId}::uuid RETURNING number_format_by_currency AS m`));
    return (res[0]?.m as Record<string, string>) ?? {};
  });
}

/** Ürün-bazlı biçim override ayarlar/siler (format=null → override kaldır, feed/para-birimi çözümüne döner). */
export async function setProductNumberFormat(tenantId: string, feedId: string, productIds: string[], format: NumberFormat | null): Promise<number> {
  if (productIds.length === 0) return 0;
  return withTenant(tenantId, async (tx) => {
    const res = await tx.execute(sql`
      UPDATE feed_products SET number_format = ${format}, updated_at = now()
      WHERE feed_id = ${feedId}::uuid AND id IN (${sql.join(productIds.map((id) => sql`${id}::uuid`), sql`, `)})`);
    return (res as { count?: number }).count ?? productIds.length;
  });
}

export interface ReparseResult { scanned: number; updated: number; noRaw: number; invalidVat: number; changedMscIds: string[] }

/**
 * reparse'ta priceConverted'i KUR ÇEKMEDEN hesaplar (saf, test edilebilir). TRY → fiyatın kendisi; döviz →
 * saklı etkin kuru (oldConv/oldPrice) yeni fiyata orantılı taşır. Fiyat değişmediyse newConv=oldConv (no-op);
 * kur bilinmiyorsa oldConv KORUNUR (asla NULL'lanmaz). Bkz. reparseFeedPrices docstring.
 */
export function reparseConverted(normCur: string, newPrice: string | null, oldPrice: string | null, oldConv: string | null): string | null {
  if (normCur === "TRY") return newPrice;
  if (oldPrice != null && Number(oldPrice) !== 0 && oldConv != null && newPrice != null) {
    return String(Math.round(Number(oldConv) * (Number(newPrice) / Number(oldPrice)) * 100) / 100);
  }
  return oldConv;
}

/**
 * price_raw'dan `price`'ı YENİDEN AYRIŞTIRIR — feed'i baştan indirmeden. Amaç YALNIZ ondalık-biçim düzeltmesidir.
 * Biçim önceliği: ürün override > para-birimi override > feed default.
 *
 * KUR (priceConverted / TL karşılığı) YENİDEN ÇEKİLMEZ. Döviz ürünlerde etkin kur, saklı `oldConv/oldPrice`
 * oranından KORUNUR: newConv = oldConv × (newPrice/oldPrice). Böylece (a) biçim düzeltmesi ürünün kurunu
 * değiştirmez → doğru-biçimli döviz ürünler HİÇ dokunulmaz (oran 1 → numEq → update yok); (b) fiyat gerçekten
 * düzeldiyse (ör. 12435→12.435) TL karşılığı da orantılı düzelir; (c) TCMB/manuel kur HİÇ çekilmez → ne XML-kur
 * feed'inde yanlış kur ikamesi, ne de ağ hatasında priceConverted'i NULL'lama olur. TRY için newConv = newPrice.
 * Kuru bilinmeyen (oldConv/oldPrice yok) döviz ürünlerde priceConverted KORUNUR (asla silinmez) — tam TL
 * karşılığı için feed baştan çalıştırılmalı. Değişenler MSC'lere yayılır + "senkron bekliyor" işaretlenir.
 */
export async function reparseFeedPrices(tenantId: string, feedId: string): Promise<ReparseResult> {
  const feedRow = await withTenant(tenantId, (tx) => tx.query.supplierFeeds.findFirst({ where: eq(schema.supplierFeeds.id, feedId) }));
  if (!feedRow) return { scanned: 0, updated: 0, noRaw: 0, invalidVat: 0, changedMscIds: [] };
  const feed = feedRow as { numberFormat?: string; numberFormatByCurrency?: Record<string, string>; fallbackCurrency?: string };
  const feedDefault = asFmt(feed.numberFormat);
  const byCurrency = feed.numberFormatByCurrency ?? {};
  const fallback = feed.fallbackCurrency ?? "TRY";

  const numEq = (a: string | null, b: string | null) => (a == null && b == null) || (a != null && b != null && Number(a) === Number(b));

  let scanned = 0, updated = 0, noRaw = 0, invalidVat = 0;
  let cursor = "00000000-0000-0000-0000-000000000000";
  const BATCH = 1000;
  for (;;) {
    const batch = await withTenant(tenantId, (tx) => tx.execute(sql`
      SELECT id::text AS id, match_value, price_raw, currency, price::text AS price, price_converted::text AS price_converted, vat::text AS vat, number_format
      FROM feed_products
      WHERE feed_id = ${feedId}::uuid AND removed_at IS NULL AND id > ${cursor}::uuid
      ORDER BY id LIMIT ${BATCH}`));
    const rows = rowsOf(batch);
    if (rows.length === 0) break;
    cursor = String(rows[rows.length - 1].id);
    scanned += rows.length;

    const upd: { id: string; price: string | null; priceConverted: string | null; currency: string }[] = [];
    for (const r of rows) {
      const raw = r.price_raw ? String(r.price_raw) : null;
      if (!raw) { noRaw++; continue; }
      const curRaw = (r.currency as string | null)?.trim() ? String(r.currency) : fallback;
      const normCur = normalizeCurrency(curRaw);
      const fmt = resolveNumberFormat(normCur, feedDefault, byCurrency, r.number_format as string | null);
      const parsed = parseFeedPrice(raw, r.vat as string | null, fmt, feedRow.pricesIncludeVat, true);
      if (parsed.error) { invalidVat++; continue; }
      const newPrice = parsed.price;
      const oldPrice = r.price != null ? String(r.price) : null;
      const oldConv = r.price_converted != null ? String(r.price_converted) : null;
      // priceConverted: kur ÇEKME — etkin kuru koru (saf fonksiyon reparseConverted).
      const newConv = reparseConverted(normCur, newPrice, oldPrice, oldConv);
      if (!numEq(newPrice, oldPrice) || !numEq(newConv, oldConv) || normCur !== String(r.currency ?? "")) {
        upd.push({ id: String(r.id), price: newPrice, priceConverted: newConv, currency: normCur });
      }
    }
    if (upd.length) {
      await withTenant(tenantId, (tx) => tx.execute(sql`
        UPDATE feed_products p SET
          price = v.price, price_converted = v.price_converted, currency = v.currency, updated_at = now()
        FROM (VALUES ${sql.join(upd.map((u) => sql`(${u.id}::uuid, ${u.price}::numeric, ${u.priceConverted}::numeric, ${u.currency}::text)`), sql`, `)}) AS v(id, price, price_converted, currency)
        WHERE p.id = v.id`));
      updated += upd.length;
    }
  }

  // Değişiklik varsa MSC'lere yay + senkron bekliyor işaretle (site yazımı worker-drain / sonraki turda).
  let changedMscIds: string[] = [];
  if (updated > 0) {
    try {
      const propagated = await propagateFeedToMscs(tenantId, feedId);
      changedMscIds = propagated.volatile;
      if (changedMscIds.length) await markPublicationsPendingSync(tenantId, changedMscIds);
    } catch { /* propagate hatası reparse sonucunu bozmasın; sonraki feed turu toparlar */ }
  }
  return { scanned, updated, noRaw, invalidVat, changedMscIds };
}
