"use server";
// Toplu yayın başarısızlıkları: nedenleri ürün bilgisiyle anlaşılır hale getir + "sitedeki ürünle eşleştir" çözümü.
import {
  getChannelCredentials, getMasterStockCard, listMscsByIdsOrSkus, upsertPublication, setPublicationResult, findPublicationByWooId, insertSyncLogs,
  linkMscToFeedProduct, sameGtin, logAuditEvents, movePublicationToMsc,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { wooRequest } from "@/lib/woo/client";
import { classifyPublishFailure, type FailureInfo } from "@/lib/msc/publishFailure";
import { mscPricingOf } from "@/lib/msc/publishCore";
import { syncPublishedPrices } from "./[id]/publishActions";

export interface FailureRow extends FailureInfo {
  id: string; name: string; sku: string | null; image: string | null; reason: string;
  /** Bilinen veri eksikleri (fiyat 0, görsel yok, SKU yok) — hatanın asıl sebebi olabilir. */
  warnings: string[];
}

/** Başarısız ürünleri ürün bilgisiyle zenginleştirir ve kaydını sync günlüğüne yazar (sonradan Site > Günlük'te görünür). */
export async function describePublishFailures(channelId: string, failures: { id: string; reason: string }[]): Promise<FailureRow[]> {
  const tid = await currentTenantId();
  if (!tid || !failures.length) return [];
  const cards = await listMscsByIdsOrSkus(tid, failures.map((f) => f.id), []);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const rows = failures.map((f) => {
    const m = byId.get(f.id);
    const warnings: string[] = [];
    if (m) {
      const sale = mscPricingOf(m as Parameters<typeof mscPricingOf>[0]).saleIncVatTRY;
      if (!(sale > 0)) warnings.push("Satış fiyatı 0");
      if (!(m.images ?? []).length) warnings.push("Görsel yok");
      if (!m.sku) warnings.push("Stok kodu (SKU) yok");
    }
    let info = classifyPublishFailure(f.reason);
    // Ham mesaj belirsizse ama fiyat 0 ise asıl neden budur.
    if (info.kind === "other" && warnings.includes("Satış fiyatı 0")) info = classifyPublishFailure("price 0");
    // SKU'su olmayan üründe "eşleştir" çalışmaz.
    if (info.fix === "link_sku" && !m?.sku) info = { ...info, fix: "open_product", fixLabel: "Ürünü aç" };
    return { id: f.id, name: m?.name ?? "Ürün", sku: m?.sku ?? null, image: m?.images?.[0] ?? null, reason: f.reason, warnings, ...info };
  });
  await insertSyncLogs(tid, rows.map((r) => ({ channelId, mscId: r.id, sku: r.sku ?? "", action: "error", source: "publish", note: `Yayınlanamadı: ${r.reason}`.slice(0, 500) }))).catch(() => {});
  return rows;
}

/** Sitede aynı SKU'lu ürün varsa yeni ürün açmak yerine o ürünü bu karta bağlar, fiyat/stoğu hemen gönderir. */
export async function linkExistingBySku(mscId: string, channelId: string): Promise<{ ok: boolean; wooProductId?: number; error?: string; ghost?: boolean; mergedInto?: { id: string; name: string } }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const [c, m] = await Promise.all([getChannelCredentials(tid, channelId), getMasterStockCard(tid, mscId)]);
  if (!c || !m) return { ok: false, error: "Site ya da ürün bulunamadı." };
  if (!m.sku) return { ok: false, error: "Ürünün stok kodu yok; SKU ile eşleştirilemez." };
  const res = await wooRequest(c, `/products?sku=${encodeURIComponent(m.sku)}&status=any&per_page=5`);
  if (!res.ok) return { ok: false, error: `Site sorgusu başarısız (HTTP ${res.status}).` };
  const list = (await res.json()) as { id?: number; name?: string; sku?: string; status?: string; type?: string }[];
  const hit = list.find((p) => (p.sku ?? "").trim().toLocaleLowerCase("tr") === m.sku!.trim().toLocaleLowerCase("tr")) ?? null;
  // Hiçbir üründe yok ama WooCommerce "var" diyorsa SKU, sitenin arama tablosundaki eski bir satırda kalmıştır.
  if (!hit?.id) return { ok: false, ghost: true, error: "Sitede bu stok kodlu bir ürün yok — SKU sitenin arama tablosunda eski bir kayıtta kalmış. “Arama tablosunu onar” ile düzeltin." };
  if (hit.type === "variation") return { ok: false, error: "Bu SKU sitede bir varyasyona ait; varyasyonlar otomatik eşleştirilmez." };
  const owner = await findPublicationByWooId(tid, channelId, hit.id);
  if (owner && owner.mscId !== mscId) {
    // Sitedeki ürün, aynı SKU/barkodlu MANUEL (tedarikçisiz — siteden devralınmış) karta bağlı ve bu kart XML'den geliyorsa:
    // aynı ürünün iki kartı var. Yeni ürün açmak yerine kartları BİRLEŞTİR: manuel kart sitedeki bağıyla kalır, XML
    // tedarikçi kaynağı ona bağlanır (fiyat/stok artık XML'den), kopya XML kartı geri alınabilir çöpe gider.
    const other = await getMasterStockCard(tid, owner.mscId);
    // Sahip kart ÇÖPTEYSE (ör. eski manuel kart çöpe atılmış ama sitedeki ürün açık kalmış): ona birleştirmek ürünü
    // çöpe gömer (hiçbir listede görünmez). Bunun yerine sitedeki bağ bu canlı karta taşınır; çöpteki kart çöpte kalır.
    if (other?.deletedAt) {
      const mv = await movePublicationToMsc(tid, owner.id, mscId);
      if (!mv.ok) return { ok: false, error: mv.error };
      const uid = await currentUserId().catch(() => null);
      await logAuditEvents(tid, [{ userId: uid, action: "msc.publication.move", entity: "msc", entityId: mscId, meta: { name: m.name, note: `Sitedeki #${hit.id} çöpteki “${other.name}” kartına bağlıydı; bu karta taşındı.` } }]).catch(() => {});
      await insertSyncLogs(tid, [{ channelId, mscId, sku: m.sku, action: "link", source: "publish", note: `Sitedeki #${hit.id} çöpteki karttan bu karta taşındı.` }]).catch(() => {});
      await syncPublishedPrices(mscId).catch(() => null);
      return { ok: true, wooProductId: hit.id };
    }
    const same = !!other && ((!!m.sku && !!other.sku && m.sku.trim().toLocaleLowerCase("tr") === other.sku.trim().toLocaleLowerCase("tr"))
      || (!!m.barcode && !!other.barcode && sameGtin(m.barcode, other.barcode)));
    const otherManual = !!other && !other.feedId && !other.sourceFeedProductId && !other.supplierId;
    if (other && same && otherManual && m.sourceFeedProductId) {
      const r = await linkMscToFeedProduct(tid, other.id, m.sourceFeedProductId, m.id, undefined, true);
      if (!r.ok) return { ok: false, error: `Kartlar birleştirilemedi: ${r.error ?? r.conflict?.merge?.reason ?? "bilinmeyen neden"}` };
      const uid = await currentUserId().catch(() => null);
      await logAuditEvents(tid, [
        { userId: uid, action: "msc.source.merge", entity: "msc", entityId: other.id, meta: { name: other.name, note: `Yayın hatası (mükerrer stok kodu) çözümü: XML kartı “${m.name}” bu karta birleştirildi; tedarikçi kaynağı bağlandı.` } },
        { userId: uid, action: "msc.source.merged-away", entity: "msc", entityId: m.id, meta: { name: m.name, note: `“${other.name}” kartına birleştirildi (sitede #${hit.id} o karta bağlıydı).` } },
      ]).catch(() => {});
      await insertSyncLogs(tid, [{ channelId, mscId: other.id, sku: other.sku ?? m.sku, action: "link", source: "publish", note: `Kopya XML kartı birleştirildi; sitedeki #${hit.id} artık XML tedarikçi kaynağıyla güncellenir.` }]).catch(() => {});
      await syncPublishedPrices(other.id).catch(() => null);
      return { ok: true, wooProductId: hit.id, mergedInto: { id: other.id, name: other.name } };
    }
    return { ok: false, error: `Sitedeki ürün zaten başka bir kartınıza bağlı: “${owner.mscName ?? owner.mscId}”${other && !otherManual ? " (o kart da bir tedarikçiye bağlı — iki tedarikçi kaynağı otomatik birleştirilmez)" : ""}. O kartı açıp kontrol edin.` };
  }
  const { id } = await upsertPublication(tid, { mscId, channelId });
  await setPublicationResult(tid, id, { wooProductId: hit.id, status: "published", lastPublishedAt: new Date() });
  await insertSyncLogs(tid, [{ channelId, mscId, sku: m.sku, action: "link", source: "publish", note: `Sitedeki mevcut ürünle eşleştirildi (#${hit.id}${hit.status && hit.status !== "publish" ? `, durum: ${hit.status}` : ""})` }]).catch(() => {});
  await syncPublishedPrices(mscId).catch(() => null);
  return { ok: true, wooProductId: hit.id };
}

/** WooCommerce > Durum > Araçlar > "Ürün arama tablolarını yeniden oluştur" aracını REST ile çalıştırır.
 *  Tablo sitedeki GERÇEK ürünlerden yeniden kurulur; ürün silinmez. Büyük katalogda site bunu birkaç dakikada arka planda bitirir. */
export async function repairWooLookupTables(channelId: string): Promise<{ ok: boolean; message?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  const res = await wooRequest(c, "/system_status/tools/regenerate_product_lookup_tables", { method: "PUT", body: JSON.stringify({ confirm: true }), headers: { "content-type": "application/json" } });
  const j = await res.json().catch(() => ({})) as { success?: boolean; message?: string; code?: string };
  if (!res.ok || j.success === false) {
    const perm = res.status === 401 || res.status === 403;
    return { ok: false, error: perm ? "Site API anahtarının bu aracı çalıştırma yetkisi yok. WordPress'te WooCommerce > Durum > Araçlar > “Ürün arama tablolarını yeniden oluştur”u elle çalıştırın." : `Site aracı çalıştırmadı: ${j.message ?? `HTTP ${res.status}`}` };
  }
  await insertSyncLogs(tid, [{ channelId, sku: "", action: "link", source: "manual", note: "WooCommerce ürün arama tabloları yeniden oluşturma başlatıldı (yinelenen SKU hatası onarımı)." }]).catch(() => {});
  return { ok: true, message: j.message || "Onarım başlatıldı." };
}
