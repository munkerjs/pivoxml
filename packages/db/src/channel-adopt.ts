import { and, asc, eq, isNotNull, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { bulkCreateMscFromProducts } from "./msc";
import type { MscRow } from "./msc";
import { isMarketplaceType } from "./channels";
import { ADOPT_SUSP, ADOPT_NEEDS_REVIEW, ADOPT_ADOPTABLE, ADOPT_CANDIDATE, SITE_ONLY_ADOPTABLE } from "./channel-reconcile";

/**
 * MAĞAZA DEVRALMA — FAZ 2 (BAĞLAMA). Siteye SIFIR yazım: yalnız bizim DB'de MSC + yayın bağı kurar.
 * Spec: docs/superpowers/specs/2026-07-06-store-adoption-live-design.md
 * - Mevcut site fiyatı KORUNUR: yeni MSC'ye supplier_margin=0 + margin_type='fixed' +
 *   margin_value=(hedefNet − netMaliyetTRY)/fx geri-hesabı (motor: (cost_foreign×(1+sup/100)+mv)×fx).
 * - Yayın updateFields=NULL → tüm "Güncellenecek Alanlar" AKTİF (null=hepsi). Fiyat back-calc ile
 *   korunduğundan devralma sonrası ilk senkron fiyatı değiştirmez; stok/içerik ise artık bizden akar.
 *   (Kullanıcı isteği 2026-07-07: devralınan ürün tam yönetilsin — hepsi aktif gelsin.)
 * - Bu modülde HTTP/Woo çağrısı YOKTUR (devralma anında siteye yazım yoktur; senkron sonraki feed turunda).
 */

export interface AdoptBatchResult {
  processed: number;       // bu partide işaretlenen satır
  createdMsc: number;      // yeni oluşturulan MSC
  linkedExisting: number;  // zaten var olan MSC'ye bağlanan
  skipped: number;         // atlanan (feed ürünü yok / MSC başka ürüne bağlı)
  remaining: number;       // devralınmayı bekleyen aday sayısı (parti sonrası)
  // Bu partide bağlanan (wooId→mscId) çiftleri: eylem katmanı site içeriğini (açıklama/SEO/görsel)
  // çekip yeni MSC'lere yazmak için kullanır (isNew=true olanlar; sitedeki gerçek veri esas alınır).
  adopted: { wooId: number; mscId: string; isNew: boolean }[];
}
export interface AdoptStats { adopted: number; candidates: number; suspiciousExcluded: number; needsReview: number; rejected: number }

type Row = { id: string; sku: string; wooId: number; wooPrice: string | null; chosenFp: string | null };

const rowsOf = (r: unknown): Record<string, unknown>[] =>
  ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as Record<string, unknown>[];

// Koşullar channel-reconcile'da tek yerde tanımlı (grid "Devralınabilir" filtresi ile sayı aynı kümeyi görsün).
const SUSP = ADOPT_SUSP, NEEDS_REVIEW = ADOPT_NEEDS_REVIEW, ADOPTABLE = ADOPT_ADOPTABLE;

// Drizzle sql şablonu JS dizisini tuple'a açar → any(array[...]) kurmak gerekir.
const uuidArr = (v: string[]) => sql`array[${sql.join(v.map((x) => sql`${x}::uuid`), sql`, `)}]`;
const txtArr = (v: string[]) => sql`array[${sql.join(v.map((x) => sql`${x}`), sql`, `)}]::text[]`;

/** Bir parti devral: aday satırları MSC'ye (yoksa oluşturarak) bağlar + yayın kaydı açar + işaretler. */
export async function adoptReconcileBatch(
  tenantId: string,
  channelId: string,
  opts: { ids?: string[]; limit?: number; zeroMargin?: boolean } = {},
): Promise<AdoptBatchResult> {
  const limit = opts.limit ?? 200;
  const res: AdoptBatchResult = { processed: 0, createdMsc: 0, linkedExisting: 0, skipped: 0, remaining: 0, adopted: [] };

  // 1) Adaylar + kanal KDV ayarı. ids verilirse (elle seçim) şüpheli filtresi UYGULANMAZ (bilinçli seçim).
  const { rows, taxInc, isMp } = await withTenant(tenantId, async (tx) => {
    const ch = rowsOf(await tx.execute(sql`select prices_tax_inclusive, type from channels where id = ${channelId}`))[0];
    if (!ch) throw new Error("Kanal bulunamadı.");
    const base = sql`channel_id = ${channelId} and matched and adopted_msc_id is null and sku <> ''`;
    const where = opts.ids?.length
      ? sql`${base} and match_status <> 'rejected' and id = any(${uuidArr(opts.ids)})`
      : sql`${base} and ${ADOPTABLE}`;
    const list = rowsOf(await tx.execute(sql`
      select id, sku, woo_id, woo_price, chosen_feed_product_id from channel_reconcile_items where ${where} order by id limit ${limit}
    `));
    // Pazaryeri taraması fiyatı zaten KDV-HARİÇ net saklar → geri-hesapta KDV bir daha ÇIKARILMAZ.
    // TÜM pazaryeri tipleri (trendyol/hepsiburada/n11) — yalnız 'trendyol' kontrolü HB/N11 devralmasında
    // hem KDV'yi çift düşürür hem yayın bağını woo_product_id'ye yazardı (external_sku yerine).
    const isMp = isMarketplaceType(String(ch.type));
    return {
      taxInc: !!ch.prices_tax_inclusive && !isMp,
      isMp,
      rows: list.map((r): Row => ({ id: String(r.id), sku: String(r.sku), wooId: Number(r.woo_id), wooPrice: r.woo_price != null ? String(r.woo_price) : null, chosenFp: r.chosen_feed_product_id != null ? String(r.chosen_feed_product_id) : null })),
    };
  });
  if (rows.length === 0) return res;

  // 2) SKU → en ucuz aktif feed ürünü (taramayla aynı kural: min net maliyet).
  const skus = [...new Set(rows.map((r) => r.sku))];
  const fpBySku = await withTenant(tenantId, async (tx) => {
    const list = rowsOf(await tx.execute(sql`
      select distinct on (p.match_value) p.match_value as key, p.id
      from feed_products p
      where p.status = true and p.match_value = any(${txtArr(skus)})
      order by p.match_value, (p.price_converted
        * (1 - coalesce(p.discount1,0)/100) * (1 - coalesce(p.discount2,0)/100)
        * (1 - coalesce(p.discount3,0)/100) * (1 - coalesce(p.discount4,0)/100)
        * (1 - coalesce(p.discount5,0)/100)) asc nulls last
    `));
    return new Map(list.map((r) => [String(r.key), String(r.id)]));
  });

  // Her satırın kullanacağı feed ürünü: kullanıcı seçtiyse o, yoksa en ucuz.
  const fpOfRow = (r: Row): string | undefined => r.chosenFp ?? fpBySku.get(r.sku);

  // 3) Var olan MSC'ler (sourceFeedProductId ile) — yenilerle ayrım için ÖNCE oku.
  const fpIds = [...new Set(rows.map(fpOfRow).filter((x): x is string => !!x))];
  const readMscByFp = async (): Promise<Map<string, string>> =>
    withTenant(tenantId, async (tx) => {
      const list = rowsOf(await tx.execute(sql`
        select id, source_feed_product_id as fp from master_stock_cards where source_feed_product_id = any(${uuidArr(fpIds)})
      `));
      return new Map(list.map((r) => [String(r.fp), String(r.id)]));
    });
  const beforeMap = await readMscByFp();

  // 4) Eksik MSC'leri oluştur (mükerrer koruması bulkCreate içinde de var).
  const toCreate = fpIds.filter((id) => !beforeMap.has(id));
  if (toCreate.length) await bulkCreateMscFromProducts(tenantId, toCreate);
  const afterMap = await readMscByFp();
  const newMscIds = new Set([...afterMap.entries()].filter(([fp]) => !beforeMap.has(fp)).map(([, msc]) => msc));

  // Satır → MSC eşlemesi (feed ürünü bulunamayanlar atlanır; havuz değişmiş olabilir).
  type Linked = Row & { mscId: string; isNew: boolean };
  const linked: Linked[] = [];
  for (const r of rows) {
    const fp = fpOfRow(r);
    const msc = fp ? afterMap.get(fp) : undefined;
    if (!msc) { res.skipped++; continue; }
    linked.push({ ...r, mscId: msc, isNew: newMscIds.has(msc) });
  }
  if (linked.length === 0) { res.remaining = await countCandidates(tenantId, channelId, opts.ids); return res; }

  // 5) YENİ MSC'lere fiyat geri-hesabı (mevcut site fiyatı korunur) + published=true.
  //    Mevcut MSC'lerin marjına DOKUNULMAZ (başka kanalları etkiler) — yalnız published=true yapılır.
  //    Aynı MSC'ye birden çok satır düşerse ilk satırın fiyatı esas alınır (distinct on).
  const newWithPrice = [...new Map(linked.filter((l) => l.isNew).map((l) => [l.mscId, l])).values()];
  await withTenant(tenantId, async (tx) => {
    if (newWithPrice.length) {
      const values = sql.join(newWithPrice.map((l) => sql`(${l.mscId}::uuid, ${l.wooPrice}::numeric)`), sql`, `);
      await tx.execute(sql`
        update master_stock_cards m set
          supplier_margin = case when v.woo_price is not null then 0 else m.supplier_margin end,
          margin_type = case when v.woo_price is not null then 'fixed'::msc_margin_type else m.margin_type end,
          margin_value = ${opts.zeroMargin
            ? sql`case when v.woo_price is not null then 0 else m.margin_value end`
            : sql`case when v.woo_price is not null and coalesce(m.fx_rate, 1) > 0 then
            round((
              (v.woo_price / (case when ${taxInc} then (1 + coalesce(m.vat_rate, 0) / 100) else 1 end))
              - (coalesce(m.list_price, 0)
                 * (1 - coalesce(m.discount1,0)/100) * (1 - coalesce(m.discount2,0)/100)
                 * (1 - coalesce(m.discount3,0)/100) * (1 - coalesce(m.discount4,0)/100)
                 * (1 - coalesce(m.discount5,0)/100)
                 * coalesce(m.fx_rate, 1))
            ) / coalesce(nullif(m.fx_rate, 0), 1), 4)
            else m.margin_value end`},
          published = true,
          updated_at = now()
        from (values ${values}) as v(id, woo_price)
        where m.id = v.id::uuid
      `);
    }
    const existingIds = [...new Set(linked.filter((l) => !l.isNew).map((l) => l.mscId))];
    if (existingIds.length) {
      await tx.execute(sql`update master_stock_cards set published = true, updated_at = now() where id = any(${uuidArr(existingIds)}) and published = false`);
    }
  });

  // 6) Yayın bağları: (mscId, channelId) upsert + wooProductId/status. Tek MSC bu kanalda tek ürüne bağlanır;
  //    çakışan (aynı SKU'lu ikinci Woo ürünü) atlanır.
  const marks: { rowId: string; mscId: string; created: boolean }[] = [];
  await withTenant(tenantId, async (tx) => {
    // Bağlantısız ürün onarımı/silmesiyle aynı kanal kilidi. Taramadan sonra silinen
    // bir Woo ürünü için eski aday listesinden yeniden yayın bağı oluşturma.
    await tx.execute(sql`select id from channels where id = ${channelId}::uuid for update`);
    const stillPresent = new Set(rowsOf(await tx.execute(sql`select c.id from channel_reconcile_items c
      where c.channel_id = ${channelId}::uuid and c.id = any(${uuidArr(linked.map(l => l.id))})
        and c.adopted_msc_id is null
        and not exists (select 1 from msc_publications p where p.channel_id = c.channel_id and (p.woo_product_id = c.woo_id or p.woo_parent_id = c.woo_id))
        and not exists (select 1 from msc_variant_parents vp where vp.channel_id = c.channel_id and c.woo_id = any(vp.retired_ids))
      for update of c`)).map(r => String(r.id)));
    const mscIds = [...new Set(linked.map((l) => l.mscId))];
    const pubs = rowsOf(await tx.execute(sql`
      select id, msc_id, woo_product_id from msc_publications where channel_id = ${channelId} and msc_id = any(${uuidArr(mscIds)})
    `));
    const pubByMsc = new Map(pubs.map((p) => [String(p.msc_id), { id: String(p.id), wooId: p.woo_product_id != null ? Number(p.woo_product_id) : null }]));
    const claimed = new Set<string>(); // aynı partide aynı MSC'yi iki satır almasın

    for (const l of linked) {
      if (!stillPresent.has(l.id)) { res.skipped++; continue; }
      const pub = pubByMsc.get(l.mscId);
      if (claimed.has(l.mscId) || (pub && pub.wooId != null && pub.wooId !== l.wooId)) { res.skipped++; continue; }
      claimed.add(l.mscId);
      if (pub) {
        // Pazaryeri: kimlik barkod (external_sku); site: wooProductId.
        // update_fields = NULL → "Güncellenecek Alanlar"ın HEPSİ aktif (null=hepsi). Fiyat back-calc ile
        // korunduğundan ilk senkron fiyatı DEĞİŞTİRMEZ; stok/içerik ise artık bizim tarafımızdan yönetilir.
        if (isMp) await tx.execute(sql`
          update msc_publications set external_sku = ${l.sku}, status = 'published',
            update_fields = null, updated_at = now()
          where id = ${pub.id}::uuid
        `);
        else await tx.execute(sql`
          update msc_publications set woo_product_id = ${l.wooId}, status = 'published',
            update_fields = null, updated_at = now()
          where id = ${pub.id}::uuid
        `);
      } else {
        if (isMp) await tx.execute(sql`
          insert into msc_publications (tenant_id, msc_id, channel_id, external_sku, status, update_fields, manual_stock)
          values (${tenantId}::uuid, ${l.mscId}::uuid, ${channelId}::uuid, ${l.sku}, 'published', null, 0)
          on conflict (msc_id, channel_id) do update set external_sku = excluded.external_sku, status = 'published', update_fields = null, updated_at = now()
        `);
        else await tx.execute(sql`
          insert into msc_publications (tenant_id, msc_id, channel_id, woo_product_id, status, update_fields, manual_stock)
          values (${tenantId}::uuid, ${l.mscId}::uuid, ${channelId}::uuid, ${l.wooId}, 'published', null, 0)
          on conflict (msc_id, channel_id) do update set woo_product_id = excluded.woo_product_id, status = 'published', update_fields = null, updated_at = now()
        `);
      }
      marks.push({ rowId: l.id, mscId: l.mscId, created: l.isNew });
      res.adopted.push({ wooId: l.wooId, mscId: l.mscId, isNew: l.isNew });
      if (l.isNew) res.createdMsc++; else res.linkedExisting++;
    }

    // 7) Tarama satırlarını işaretle.
    if (marks.length) {
      const mv = sql.join(marks.map((m) => sql`(${m.rowId}::uuid, ${m.mscId}::uuid, ${m.created})`), sql`, `);
      await tx.execute(sql`
        update channel_reconcile_items c set adopted_msc_id = v.msc_id, adopted_created = v.created
        from (values ${mv}) as v(id, msc_id, created)
        where c.id = v.id
      `);
    }
  });

  res.processed = marks.length;
  res.remaining = await countCandidates(tenantId, channelId, opts.ids);
  return res;
}

export interface AdoptedSiteContent {
  mscId: string;
  name?: string | null;
  brand?: string | null;
  category?: string | null;
  vatRate?: string | null; // KDV oranı (Woo tax_class→oran) — "Siteden Güncelle"de doldurulur
  shortDescription?: string | null;
  longDescription?: string | null;
  images?: string[] | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  metaKeywords?: string[] | null;
  sefUrl?: string | null;
  // Kimlik alanları: yalnız MSC'de BOŞSA yazılır (feed-eşleşen kartın SKU/barkod/MPN'ini ezmemek için).
  sku?: string | null;
  barcode?: string | null;
  modelNo?: string | null;
}

/** Devralınan MSC'lere SİTEDEN çekilen içerik/SEO/görselleri yazar (feed verisinin üzerine yazar,
 *  böylece MSC sitedeki gerçek veriyle tutarlı olur). Kilitli alanlar (locked_fields) KORUNUR;
 *  verilmeyen/boş alanlara dokunulmaz. Döndürülen: güncellenen MSC sayısı. */
export async function setAdoptedSiteContent(tenantId: string, items: AdoptedSiteContent[]): Promise<number> {
  const clean = items.filter((i) => i.mscId);
  if (clean.length === 0) return 0;
  return withTenant(tenantId, async (tx) => {
    let updated = 0;
    for (const it of clean) {
      const cur = rowsOf(await tx.execute(sql`select locked_fields, sku, barcode, model_no from master_stock_cards where id = ${it.mscId}::uuid`))[0];
      if (!cur) continue;
      const locked = new Set<string>(Array.isArray(cur.locked_fields) ? (cur.locked_fields as string[]) : []);
      const sets: SQL[] = [];
      const put = (field: string, col: string, v: string | null | undefined) => {
        if (v == null || v === "" || locked.has(field)) return;
        sets.push(sql`${sql.raw(col)} = ${v}`);
      };
      // Kimlik alanı: yalnız MSC'de BOŞSA yaz (mevcut feed barkodunu/MPN'ini ezme).
      const putIfEmpty = (field: string, col: string, current: unknown, v: string | null | undefined) => {
        if (v == null || v === "" || locked.has(field)) return;
        if (current != null && String(current).trim() !== "") return;
        sets.push(sql`${sql.raw(col)} = ${v}`);
      };
      putIfEmpty("sku", "sku", cur.sku, it.sku);
      putIfEmpty("barcode", "barcode", cur.barcode, it.barcode);
      putIfEmpty("modelNo", "model_no", cur.model_no, it.modelNo);
      put("name", "name", it.name);
      put("brand", "brand", it.brand);
      put("category", "category", it.category);
      put("vatRate", "vat_rate", it.vatRate);
      put("shortDescription", "short_description", it.shortDescription);
      put("longDescription", "long_description", it.longDescription);
      put("metaTitle", "meta_title", it.metaTitle);
      put("metaDescription", "meta_description", it.metaDescription);
      put("sefUrl", "sef_url", it.sefUrl);
      if (it.images && it.images.length && !locked.has("images")) sets.push(sql`images = ${JSON.stringify(it.images)}::jsonb`);
      if (it.metaKeywords && it.metaKeywords.length && !locked.has("metaKeywords")) sets.push(sql`meta_keywords = ${JSON.stringify(it.metaKeywords)}::jsonb`);
      if (sets.length === 0) continue;
      await tx.execute(sql`update master_stock_cards set ${sql.join(sets, sql`, `)}, updated_at = now() where id = ${it.mscId}::uuid`);
      updated++;
    }
    return updated;
  });
}

export interface SiteOnlyManualOpts { ids?: string[]; all?: boolean; limit?: number; brand?: string | null; category?: string | null; unit?: string | null; vat?: string | null }

/** Havuzda EŞLEŞMEYEN (site-only) reconcile satırlarını MANUEL (feed'siz) MSC'ye çevirir + mevcut Woo ürününe bağlar.
 *  Böylece sahipsiz kalmaz, bizim sistemden yönetilir. Fiyat mevcut haliyle KORUNUR (kanal KDV ayarına göre
 *  geri-hesap: margin_type=fixed, margin_value=0 → satış = list_price). Marka/Kategori/Birim/KDV kullanıcıdan gelir.
 *  all=true → seçili ids yerine TÜM site-only satırları (parti parti; limit kadar) işler.
 *  Dönüş: oluşturulan MSC sayısı + içerik çekimi için (wooId, mscId) çiftleri + kalan site-only sayısı (partili döngü için). */
export async function adoptSiteOnlyAsManual(
  tenantId: string, channelId: string, opts: SiteOnlyManualOpts,
): Promise<{ created: number; linked: number; adopted: { wooId: number; mscId: string; isNew: boolean }[]; remaining: number }> {
  const ids = opts.ids ?? [];
  if (!opts.all && ids.length === 0) return { created: 0, linked: 0, adopted: [], remaining: 0 };
  const limit = opts.limit ?? 200;
  const adopted: { wooId: number; mscId: string; isNew: boolean }[] = [];
  await withTenant(tenantId, async (tx) => {
    const ch = rowsOf(await tx.execute(sql`select prices_tax_inclusive from channels where id = ${channelId} for update`))[0];
    if (!ch) throw new Error("Kanal bulunamadı.");
    const taxInc = !!ch.prices_tax_inclusive;
    // Batch-düzeyi (kullanıcının girdiği) fallback KDV — site ürününün kendi KDV'si yoksa kullanılır.
    const optsVat = opts.vat != null && opts.vat !== "" ? (Number(opts.vat) || 0) : null;
    const base = sql`channel_id = ${channelId} and ${SITE_ONLY_ADOPTABLE}`;
    const where = opts.all ? base : sql`${base} and id = any(${uuidArr(ids)})`;
    const rows = rowsOf(await tx.execute(sql`
      select id, sku, woo_id, woo_name, woo_price, woo_stock, woo_vat, woo_category from channel_reconcile_items
      where ${where} order by id limit ${limit}
    `));
    for (const r of rows) {
      const wooId = Number(r.woo_id);
      const wooName = (r.woo_name != null ? String(r.woo_name) : "").trim() || "Ürün";
      const sku = r.sku != null && String(r.sku).trim() ? String(r.sku).trim() : null;
      const wooPrice = r.woo_price != null ? Number(r.woo_price) : null;
      const wooStock = r.woo_stock != null ? Number(r.woo_stock) : 0;
      const maxStock = wooStock > 0 ? wooStock : 1; // min stok = 1, max stok = mevcut stok (feed eşleşme kuralıyla aynı)
      // KDV: önce site ürününün kendi oranı (Woo tax_class), yoksa batch fallback'i. KDV ZORUNLU olduğu
      // için KDV-dahil site fiyatından ham liste fiyatı ancak doğru oranla ayrılabilir.
      const rowVat = r.woo_vat != null && String(r.woo_vat) !== "" ? Number(r.woo_vat) : null;
      const vatVal = rowVat != null ? rowVat : optsVat; // null ise vat_rate boş kalır (eski davranış)
      const vatNum = vatVal ?? 0;
      // Kategori: site ürününün birleşik kategorisi (","), yoksa batch seçimi.
      const category = (r.woo_category != null && String(r.woo_category).trim()) ? String(r.woo_category).trim() : (opts.category ?? null);
      // list_price = mevcut satışı verecek şekilde (KDV dahilse KDV'yi ayır). margin_type=fixed, margin_value=0.
      const listPrice = wooPrice == null ? null : (taxInc ? wooPrice / (1 + vatNum / 100) : wooPrice);
      // Aynı stok kodlu kart ZATEN varsa (ör. manuel açılmış ama bu siteye bağlanmamış) yeni kart AÇMA → ona bağla.
      // (Bu sitede yayında olan kart SITE_ONLY_ADOPTABLE ile zaten dışarıda kaldı.) Fiyat/stok/içerik o kartta kalır.
      const existing = sku ? rowsOf(await tx.execute(sql`
        select id from master_stock_cards where sku = ${sku} and deleted_at is null order by (feed_id is null) desc, created_at asc limit 1
      `))[0] : undefined;
      if (existing) {
        const mscId = String(existing.id);
        await tx.execute(sql`
          insert into msc_publications (tenant_id, msc_id, channel_id, woo_product_id, status, update_fields, manual_stock)
          values (${tenantId}::uuid, ${mscId}::uuid, ${channelId}::uuid, ${wooId}, 'published', null, 0)
          on conflict (msc_id, channel_id) do nothing
        `);
        await tx.execute(sql`update channel_reconcile_items set adopted_msc_id = ${mscId}::uuid, adopted_created = false where id = ${r.id}`);
        adopted.push({ wooId, mscId, isNew: false });
        continue;
      }
      const ins = rowsOf(await tx.execute(sql`
        insert into master_stock_cards
          (tenant_id, name, sku, min_stock, max_stock, brand, category, unit, vat_rate, list_price, cost_currency, sale_currency, fx_rate,
           margin_type, margin_value, supplier_margin, stock, published)
        values (${tenantId}::uuid, ${wooName}, ${sku}, 1, ${maxStock}, ${opts.brand ?? null}, ${category}, ${opts.unit ?? null},
           ${vatVal}, ${listPrice == null ? null : listPrice.toFixed(4)}, 'TRY', 'TRY', 1,
           'fixed'::msc_margin_type, 0, 0, ${wooStock}, true)
        returning id
      `))[0];
      const mscId = String(ins.id);
      // manual_stock = 0: siteden gelen stok zaten master_stock_cards.stock'a yazıldı (yukarıda ${wooStock}).
      // channelStock = msc.stock + manual_stock olduğundan manual_stock'a da wooStock yazmak ÇİFT SAYIM olurdu:
      // kullanıcı MSC stoğunu 0 yapınca channelStock = 0 + wooStock kalır, site 0 stoğu asla görmezdi.
      await tx.execute(sql`
        insert into msc_publications (tenant_id, msc_id, channel_id, woo_product_id, status, update_fields, manual_stock)
        values (${tenantId}::uuid, ${mscId}::uuid, ${channelId}::uuid, ${wooId}, 'published', null, 0)
        on conflict (msc_id, channel_id) do update set woo_product_id = excluded.woo_product_id, status = 'published', update_fields = null, updated_at = now()
      `);
      await tx.execute(sql`update channel_reconcile_items set adopted_msc_id = ${mscId}::uuid, adopted_created = true where id = ${r.id}`);
      adopted.push({ wooId, mscId, isNew: true });
    }
  });
  // Kalan site-only sayısı (partili döngü all modunda buna göre durur).
  const remaining = await withTenant(tenantId, async (tx) => {
    const r = rowsOf(await tx.execute(sql`select count(*)::int as c from channel_reconcile_items where channel_id = ${channelId} and ${SITE_ONLY_ADOPTABLE}`))[0];
    return Number(r?.c ?? 0);
  });
  return { created: adopted.filter((a) => a.isNew).length, linked: adopted.filter((a) => !a.isNew).length, adopted, remaining };
}

/** Devralınmayı bekleyen aday sayısı (ids verilirse o kümede kalanlar). */
async function countCandidates(tenantId: string, channelId: string, ids?: string[]): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const base = sql`channel_id = ${channelId} and matched and adopted_msc_id is null and sku <> ''`;
    const where = ids?.length ? sql`${base} and match_status <> 'rejected' and id = any(${uuidArr(ids)})` : sql`${base} and ${ADOPTABLE}`;
    const r = rowsOf(await tx.execute(sql`select count(*)::int as c from channel_reconcile_items where ${where}`))[0];
    return Number(r?.c ?? 0);
  });
}

/** Devralma durum sayıları (UI kartları). */
export async function getAdoptStats(tenantId: string, channelId: string): Promise<AdoptStats> {
  return withTenant(tenantId, async (tx) => {
    const r = rowsOf(await tx.execute(sql`
      select
        count(*) filter (where adopted_msc_id is not null)::int as adopted,
        count(*) filter (where ${ADOPT_CANDIDATE})::int as candidates,
        count(*) filter (where matched and adopted_msc_id is null and sku <> '' and match_status = 'auto' and ${SUSP})::int as suspicious,
        count(*) filter (where matched and adopted_msc_id is null and sku <> '' and match_status = 'auto' and not ${SUSP} and ${NEEDS_REVIEW})::int as needs_review,
        count(*) filter (where match_status = 'rejected')::int as rejected
      from channel_reconcile_items where channel_id = ${channelId}
    `))[0];
    return { adopted: Number(r?.adopted ?? 0), candidates: Number(r?.candidates ?? 0), suspiciousExcluded: Number(r?.suspicious ?? 0), needsReview: Number(r?.needs_review ?? 0), rejected: Number(r?.rejected ?? 0) };
  });
}

/**
 * Devralmayı geri al (kanal bazında, siteye dokunmadan):
 * bu kanaldaki devralma yayın bağları silinir; devralmada OLUŞTURULAN ve başka yayını kalmayan
 * MSC'ler silinir (öncesinde var olanlara dokunulmaz); tarama işaretleri temizlenir.
 */
export async function undoAdoption(tenantId: string, channelId: string): Promise<{ removedPublications: number; removedMscs: number; cleared: number }> {
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf(await tx.execute(sql`
      select distinct adopted_msc_id as msc, bool_or(adopted_created) as created
      from channel_reconcile_items where channel_id = ${channelId} and adopted_msc_id is not null
      group by adopted_msc_id
    `));
    if (rows.length === 0) return { removedPublications: 0, removedMscs: 0, cleared: 0 };
    const allIds = rows.map((r) => String(r.msc));
    const createdIds = rows.filter((r) => !!r.created).map((r) => String(r.msc));

    // Önce işaretleri temizle: MSC silinince FK (set null) adopted_msc_id'yi kendisi sıfırlar ama
    // adopted_created bayrağı kalırdı — sıralama bu yüzden önemli.
    const cleared = rowsOf(await tx.execute(sql`
      update channel_reconcile_items set adopted_msc_id = null, adopted_created = false
      where channel_id = ${channelId} and (adopted_msc_id is not null or adopted_created) returning id
    `)).length;
    const delPubs = rowsOf(await tx.execute(sql`
      delete from msc_publications where channel_id = ${channelId} and msc_id = any(${uuidArr(allIds)}) returning id
    `)).length;
    let delMscs = 0;
    if (createdIds.length) {
      delMscs = rowsOf(await tx.execute(sql`
        delete from master_stock_cards m where m.id = any(${uuidArr(createdIds)})
          and not exists (select 1 from msc_publications p where p.msc_id = m.id)
        returning m.id
      `)).length;
    }
    return { removedPublications: delPubs, removedMscs: delMscs, cleared };
  });
}

/** TÜM kanallardaki SİTE-devralınan MANUEL ürünleri (havuz eşleşmesiz + devralmada oluşturulan) toplu
 *  geri alır — yanlış devralmayı (ör. KDV boş çekilen) telafi etmek için. Havuz-eşleşmeli devralmalar ve
 *  ELLE oluşturulan manuel ürünler DOKUNULMAZ. Site (msc_publications) silinir, MSC + reconcile işareti
 *  temizlenir. Geri aldıktan sonra site yeniden taranıp doğru KDV/kategoriyle yeniden devralınabilir. */
/** TÜM kanallarda site-devralınan manuel ürün sayısı (geri-al butonu için). */
export async function countSiteOnlyManualAdoptions(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const r = rowsOf(await tx.execute(sql`
      select count(distinct adopted_msc_id)::int as n from channel_reconcile_items
      where adopted_msc_id is not null and adopted_created and not matched
    `))[0];
    return Number(r?.n ?? 0);
  });
}

export async function undoAllSiteOnlyManualAdoptions(tenantId: string): Promise<{ removedPublications: number; removedMscs: number; cleared: number }> {
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf(await tx.execute(sql`
      select distinct adopted_msc_id as msc from channel_reconcile_items
      where adopted_msc_id is not null and adopted_created and not matched
    `));
    if (rows.length === 0) return { removedPublications: 0, removedMscs: 0, cleared: 0 };
    const ids = rows.map((r) => String(r.msc));
    // Önce işaretleri temizle (FK set-null sonrası bayrak kalmasın), sonra site yayınlarını ve MSC'leri sil.
    const cleared = rowsOf(await tx.execute(sql`
      update channel_reconcile_items set adopted_msc_id = null, adopted_created = false
      where adopted_msc_id = any(${uuidArr(ids)}) and adopted_created and not matched returning id
    `)).length;
    const delPubs = rowsOf(await tx.execute(sql`
      delete from msc_publications where msc_id = any(${uuidArr(ids)}) returning id
    `)).length;
    const delMscs = rowsOf(await tx.execute(sql`
      delete from master_stock_cards m where m.id = any(${uuidArr(ids)})
        and not exists (select 1 from msc_publications p where p.msc_id = m.id)
      returning m.id
    `)).length;
    return { removedPublications: delPubs, removedMscs: delMscs, cleared };
  });
}

// ————————————————————————— FAZ 3: Kontrollü Fiyat/Stok Senkronu —————————————————————————

export interface AdoptedSyncRow {
  pubId: string; mscId: string; wooId: number; wooName: string; sku: string;
  wooPrice: string | null; wooStock: number | null;
  updateFields: string[] | null; manualStock: number;
  msc: MscRow; // motor fiyatı web'de hesaplanır (fiyat kuralları TS'te)
}

/** Devralınan yayınları MSC satırlarıyla sayfalı döndürür (önizleme + push için; sabit sıra). */
export async function listAdoptedForSyncPage(tenantId: string, channelId: string, limit: number, offset: number): Promise<AdoptedSyncRow[]> {
  return withTenant(tenantId, async (tx) => {
    const cri = schema.channelReconcileItems, mp = schema.mscPublications, m = schema.masterStockCards;
    const rows = await tx.select({
      pubId: mp.id, mscId: m.id, wooId: cri.wooId, wooName: cri.wooName, sku: cri.sku,
      wooPrice: cri.wooPrice, wooStock: cri.wooStock, updateFields: mp.updateFields, manualStock: mp.manualStock,
      msc: m,
    }).from(cri)
      .innerJoin(mp, and(eq(mp.channelId, cri.channelId), eq(mp.mscId, cri.adoptedMscId)))
      .innerJoin(m, eq(m.id, cri.adoptedMscId))
      .where(and(eq(cri.channelId, channelId), isNotNull(cri.adoptedMscId)))
      .orderBy(asc(mp.id)).limit(limit).offset(offset);
    return rows as unknown as AdoptedSyncRow[];
  });
}

export interface AdoptedGateStats { total: number; closed: number; priceOnly: number; stockOnly: number; both: number; openAll: number }

/** Devralınan yayınların senkron kapısı dağılımı ([]=kapalı, null=hepsi açık). */
export async function getAdoptedGateStats(tenantId: string, channelId: string): Promise<AdoptedGateStats> {
  return withTenant(tenantId, async (tx) => {
    const rows = rowsOf(await tx.execute(sql`
      select count(*)::int total,
        count(*) filter (where update_fields = '[]'::jsonb)::int closed,
        count(*) filter (where update_fields @> '["price"]'::jsonb and update_fields @> '["stock"]'::jsonb)::int both,
        count(*) filter (where update_fields @> '["price"]'::jsonb and not update_fields @> '["stock"]'::jsonb)::int price_only,
        count(*) filter (where update_fields @> '["stock"]'::jsonb and not update_fields @> '["price"]'::jsonb)::int stock_only,
        count(*) filter (where update_fields is null)::int open_all
      from msc_publications
      where channel_id = ${channelId}
        and msc_id in (select adopted_msc_id from channel_reconcile_items where channel_id = ${channelId} and adopted_msc_id is not null)
    `));
    const r = rows[0] ?? {};
    return {
      total: Number(r.total ?? 0), closed: Number(r.closed ?? 0), both: Number(r.both ?? 0),
      priceOnly: Number(r.price_only ?? 0), stockOnly: Number(r.stock_only ?? 0), openAll: Number(r.open_all ?? 0),
    };
  });
}

/** Devralınan TÜM yayınların senkron kapılarını ayarlar (feed senkronunda hangi alanlar otomatik aksın). */
export async function setAdoptedGates(tenantId: string, channelId: string, fields: string[]): Promise<number> {
  return withTenant(tenantId, async (tx) => {
    const r = rowsOf(await tx.execute(sql`
      update msc_publications set update_fields = ${JSON.stringify(fields)}::jsonb, updated_at = now()
      where channel_id = ${channelId}
        and msc_id in (select adopted_msc_id from channel_reconcile_items where channel_id = ${channelId} and adopted_msc_id is not null)
      returning id
    `));
    return r.length;
  });
}
