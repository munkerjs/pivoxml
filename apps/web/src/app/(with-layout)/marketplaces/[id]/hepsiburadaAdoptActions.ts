"use server";
// Hepsiburada Devralma: HB'deki ürünleri tarayıp yerel katalogda OLMAYANLARI manuel MSC olarak oluşturur.
import { getChannelCredentials, findMscBySkuOrBarcode, createMasterStockCard, upsertPublication, setPublicationResult, getPublication, insertSyncLogs, getTenantLimit, countMscCards } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { getMarketplaceAdapter } from "@/lib/marketplace/registry";

async function creds(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const c = await getChannelCredentials(tid, channelId);
  if (!c || c.type !== "hepsiburada") return null;
  return { tid, c };
}

export interface HbAdoptItem {
  barcode: string; merchantSku: string; name: string;
  price: number | null; stock: number; image: string | null;
  existsLocally: boolean;
}

/** HB ürünlerini tarar; her biri yerel katalogda var mı işaretler. */
export async function hbAdoptScan(channelId: string, page: number): Promise<{ ok: boolean; items?: HbAdoptItem[]; total?: number; error?: string }> {
  try {
    const m = await creds(channelId);
    if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
    const r = await getMarketplaceAdapter("hepsiburada").fetchProducts(m.c, page, 50);
    const items = await Promise.all((r.items ?? []).map(async (p) => {
      const hit = await findMscBySkuOrBarcode(m.tid, p.stockCode, p.barcode);
      return {
        barcode: p.barcode, merchantSku: p.stockCode ?? "", name: p.title,
        price: p.salePrice, stock: p.quantity, image: p.imageUrl,
        existsLocally: !!hit,
      } as HbAdoptItem;
    }));
    return { ok: true, items, total: r.total };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Seçili HB ürünlerini yerel manuel MSC olarak oluşturur + bu kanala yayın kaydı bağlar (devralma). */
export async function hbAdoptCreate(channelId: string, items: { barcode: string; merchantSku: string; name: string; price: number | null; stock: number; image: string | null }[]): Promise<{ ok: boolean; created?: number; skipped?: number; error?: string }> {
  try {
    const m = await creds(channelId);
    if (!m) return { ok: false, error: "Hepsiburada kanalı bulunamadı." };
    // Paket satış kartı limiti: kalan kapasite kadar devral; kalanı "limit" olarak atla.
    const limit = await getTenantLimit(m.tid, "maxMscCards");
    let capacity = limit == null ? Infinity : Math.max(0, limit - await countMscCards(m.tid));
    let created = 0, skipped = 0, limited = 0;
    for (const it of items) {
      const sku = (it.merchantSku || "").trim();
      const barcode = (it.barcode || "").trim();
      const hit = await findMscBySkuOrBarcode(m.tid, sku, barcode);
      if (hit) { skipped++; continue; } // zaten katalogda
      if (capacity <= 0) { limited++; continue; } // paket limiti doldu
      capacity--;
      const { id } = await createMasterStockCard(m.tid, {
        name: (it.name || sku || barcode || "Ürün").slice(0, 300),
        barcode: barcode || null, sku: sku || null,
        listPrice: it.price != null ? String(it.price) : null,
        stock: Math.max(0, Math.round(it.stock || 0)),
        images: it.image ? [it.image] : [],
        published: true,
      });
      const key = sku || barcode;
      await upsertPublication(m.tid, { mscId: id, channelId, externalSku: key });
      const pub = await getPublication(m.tid, id, channelId);
      if (pub) await setPublicationResult(m.tid, pub.id, { status: "published", lastPublishedAt: new Date() });
      await insertSyncLogs(m.tid, [{ channelId, mscId: id, sku: key, action: "link", source: "adopt", note: "Hepsiburada'dan devralındı (manuel kart)" }]).catch(() => {});
      created++;
    }
    return { ok: true, created, skipped, error: limited > 0 ? `Paket satış kartı limitiniz (${limit}) doldu; ${limited} ürün devralınamadı. Paketinizi yükseltin.` : undefined };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
