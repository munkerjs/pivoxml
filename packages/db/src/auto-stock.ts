import { and, eq, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { bulkCreateMscFromProducts } from "./msc";

// ————————————————————————————————————————————————————————————————
// Otomatik stok → İşlem Bekleyenler (hesap ayarı; tenant.settings.autoStockToPending)
// Migration gerektirmez (jsonb ayar). auto_stock kolonu ise geri-alma için kartı işaretler.
// ————————————————————————————————————————————————————————————————

/** Belirli koşulları (stok/fiyat/görsel/kategori) sağlayan havuz ürünlerini otomatik olarak
 *  İşlem Bekleyenler'e (MSC kartı) aktarma ayarı. Kapatıldığında yalnız otomatik aktarılanlar
 *  (auto_stock=true) ve canlı yayını olmayanlar havuza geri döner. */
export interface AutoStockSetting {
  enabled: boolean;
  /** Bu değere eşit veya üstünde stoğu olanlar aktarılır (varsayılan 1 = stokta olan). */
  minStock: number;
  /** TL cinsinden dönüştürülmüş fiyat (price_converted) alt sınırı; 0 = sınır yok. */
  minPrice: number;
  /** true → yalnız en az bir görseli olan ürünler. */
  requireImage: boolean;
  /** true → yalnız kategorisi dolu ürünler. */
  requireCategory: boolean;
}

export const DEFAULT_AUTO_STOCK: AutoStockSetting = {
  enabled: false, minStock: 1, minPrice: 0, requireImage: false, requireCategory: false,
};

interface TenantSettingsShape { autoStockToPending?: Partial<AutoStockSetting>; [k: string]: unknown }

function normalizeSetting(patch: Partial<AutoStockSetting> | undefined): AutoStockSetting {
  const s = { ...DEFAULT_AUTO_STOCK, ...(patch ?? {}) };
  return {
    enabled: !!s.enabled,
    minStock: Number.isFinite(s.minStock) && s.minStock > 0 ? Math.floor(s.minStock) : 1,
    minPrice: Number.isFinite(s.minPrice) && s.minPrice > 0 ? s.minPrice : 0,
    requireImage: !!s.requireImage,
    requireCategory: !!s.requireCategory,
  };
}

export async function getAutoStockSetting(tenantId: string): Promise<AutoStockSetting> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    return normalizeSetting(((row?.settings ?? {}) as TenantSettingsShape).autoStockToPending);
  });
}

export async function updateAutoStockSetting(tenantId: string, patch: Partial<AutoStockSetting>): Promise<AutoStockSetting> {
  return withTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ settings: schema.tenants.settings }).from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const cur = (row?.settings ?? {}) as TenantSettingsShape;
    // AÇIKÇA undefined verilen alanları at → spread ile stored değeri EZMESİN. Örn. { enabled: undefined }
    // gelirse enabled false'a düşüp istenmeyen toplu geri-alma tetikleyebilirdi (savunma; UI hep boolean yollar).
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<AutoStockSetting>;
    const merged = normalizeSetting({ ...(cur.autoStockToPending ?? {}), ...clean });
    await tx.update(schema.tenants).set({ settings: { ...cur, autoStockToPending: merged }, updatedAt: new Date() }).where(eq(schema.tenants.id, tenantId));
    return merged;
  });
}

/** Ayarın koşullarına uyan, henüz İşleme Alınmamış (MSC'si olmayan) havuz ürünlerini toplu olarak
 *  MSC kartına (auto_stock=true) çevirir. Feed hattı her çalıştığında çağrılır → yeni stoklanan
 *  ürünler otomatik İşlem Bekleyenler'e girer. `bulkCreateMscFromProducts` zaten MSC'si olanı ve
 *  döviz-kuru boş olanı atlar; atlananlar (kur gelince) bir sonraki çalışmada yeniden denenir. */
export async function runAutoStockToPending(tenantId: string, opts?: { maxProducts?: number }): Promise<{ created: number; skipped: number; skippedNoRate: number; scanned: number }> {
  const st = await getAutoStockSetting(tenantId);
  if (!st.enabled) return { created: 0, skipped: 0, skippedNoRate: 0, scanned: 0 };
  const cap = opts?.maxProducts && opts.maxProducts > 0 ? opts.maxProducts : 200_000;

  const ids = await withTenant(tenantId, async (tx) => {
    const p = schema.feedProducts;
    const conds: SQL[] = [
      sql`${p.removedAt} IS NULL`,
      sql`NOT EXISTS (select 1 from master_stock_cards mm where mm.source_feed_product_id = ${p.id})`,
      sql`coalesce(${p.stock},0) >= ${st.minStock}`,
    ];
    if (st.minPrice > 0) conds.push(sql`coalesce(${p.priceConverted},0) >= ${st.minPrice}`);
    if (st.requireImage) conds.push(sql`jsonb_array_length(${p.images}) > 0`);
    if (st.requireCategory) conds.push(sql`coalesce(${p.category},'') <> ''`);
    // Çevrilebilir olanları al: dövizli ama price_converted (TL) boş/0 olan ürünü bulkCreate zaten atlar
    // (kur gelmeden zararına açmamak için). Bunları pencereye ALMAZSAK, kur bekleyen büyük bir döviz feed'i
    // cap penceresini doldurup çevrilebilir TRY ürünlerini aç bırakmaz (starvation). Kur gelince (feed
    // yeniden çalışıp price_converted dolunca) otomatik uygun hale gelir.
    conds.push(sql`(${p.currency} is null or ${p.currency} = 'TRY' or coalesce(${p.priceConverted},0) > 0)`);
    const rows = await tx.select({ id: p.id }).from(p).where(and(...conds)).limit(cap);
    return rows.map((r) => r.id);
  });

  let created = 0, skipped = 0, skippedNoRate = 0;
  for (let i = 0; i < ids.length; i += 1000) {
    const chunk = ids.slice(i, i + 1000);
    const r = await bulkCreateMscFromProducts(tenantId, chunk, undefined, { autoStock: true, skipManualTwins: true });
    created += r.created; skipped += r.skipped; skippedNoRate += r.skippedNoRate;
  }
  return { created, skipped, skippedNoRate, scanned: ids.length };
}

/** Ayar kapatılınca: YALNIZ otomatik aktarılan (auto_stock=true), çöpte olmayan, feed-kaynaklı ve
 *  HERHANGİ BİR sitede GERÇEK yayını OLMAYAN kartları KALICI kaldırır → kaynak feed ürünü Bekleme
 *  Havuzu'nda yeniden görünür. Manuel/İşleme-alınmış kartlar etkilenmez.
 *
 *  KRİTİK: Bu, kullanıcının tek-tık ile TÜM tenant'ı tarayan, geri-ALINAMAZ bir HARD DELETE'tir (çöpe
 *  taşımaz). Bu yüzden revertMscsToPool'dan (kullanıcının tek tek seçtiği kartlar, ch.status=true) DAHA
 *  TUTUCU davranırız: PASİF (ch.status=false, ör. bakımdaki) bir kanalda bile ürünü canlı olan kart SİLİNMEZ
 *  — yoksa o sitede ürün yetim kalırdı. Yani "gerçek yayını yok" = hiçbir MEVCUT kanalda woo_product_id/
 *  yayınlanmış external_sku yok (kanal aktif/pasif fark etmez; yalnız kanal silinirse yayın da cascade gider). */
export async function revertAutoStockForTenant(tenantId: string): Promise<{ reverted: number }> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.delete(schema.masterStockCards)
      .where(and(
        eq(schema.masterStockCards.autoStock, true),
        sql`${schema.masterStockCards.deletedAt} is null`,
        sql`${schema.masterStockCards.sourceFeedProductId} is not null`,
        sql`not exists (select 1 from msc_publications p join channels ch on ch.id = p.channel_id where p.msc_id = ${schema.masterStockCards.id} and (p.woo_product_id is not null or (p.external_sku is not null and p.status = 'published')))`,
      ))
      .returning({ id: schema.masterStockCards.id });
    return { reverted: r.length };
  });
}
