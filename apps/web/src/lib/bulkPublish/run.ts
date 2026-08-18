import { getChannelCredentials, updateMasterStockCard } from "@velocity/db";
import { publishMscToChannel } from "../msc/publishOne";
import { applyPlanTerms } from "../msc/smartPublishCore";
import { writeBulkPublishProgress, type BulkPublishProgress } from "./progress";
import type { BulkPublishJob } from "./queue";
import type { PublishSettings } from "../msc/publishTypes";

// bulkPublishManual ile aynı varsayılanlar (updateFields:null → oluşturmada tüm alanlar gider). msc/actions
// "use server" olduğu için worker'a import edilemez → burada yeniden tanımlı (TEK literal, davranış aynı).
const BULK_DEFAULTS: PublishSettings = {
  taxClass: "", brandId: null, brandName: null, categoryId: null, categoryName: null,
  manualStock: 0, featured: false, saleEnabled: false, salePercent: "", saleFrom: "", saleTo: "",
  externalSku: null, quantityUnitId: null, taxCategoryId: null, updateFields: null,
};

const CONCURRENCY = 5;

/** Arka-plan toplu yayın: planı uygula (kategori/marka aç) + her ürünü KENDİ kategori/markasına Woo'ya aç.
 *  Canlı ilerleme Redis'e yazılır (kanal başına). Worker'dan çağrılır → RELATIVE import. */
export async function runBulkPublish(job: BulkPublishJob): Promise<{ published: number; failed: number }> {
  const { tenantId: tid, channelId, mscIds, plan, opts } = job;
  const startedAt = Date.now();
  const total = mscIds.length;
  const base = (): BulkPublishProgress => ({ state: "running", total, processed: 0, published: 0, failed: 0, createdCats: 0, createdBrands: 0, startedAt, finishedAt: null, current: null, failures: [] });

  try {
    const c = await getChannelCredentials(tid, channelId);
    if (!c) { await writeBulkPublishProgress(tid, channelId, { ...base(), state: "error", finishedAt: Date.now(), error: "Site bulunamadı." }); return { published: 0, failed: 0 }; }
    if (c.type === "smartstore") { await writeBulkPublishProgress(tid, channelId, { ...base(), state: "error", finishedAt: Date.now(), error: "Toplu yayın SmartStore'da kullanılamaz." }); return { published: 0, failed: 0 }; }
    if (total === 0) { await writeBulkPublishProgress(tid, channelId, { ...base(), state: "done", finishedAt: Date.now() }); return { published: 0, failed: 0 }; }

    await writeBulkPublishProgress(tid, channelId, base());

    // 1) Ekstra Kâr (marj) verildiyse yayından ÖNCE seçili kartlara uygula → yayınlanan fiyat yeni marjı yansıtır.
    // Bu faz + kategori hazırlığı dakikalar sürebilir; panel "0/total"da donmuş görünmesin diye `current` yaz.
    if (opts?.marginType && Number.isFinite(opts.marginValue)) {
      await writeBulkPublishProgress(tid, channelId, { ...base(), current: "Ekstra kâr uygulanıyor…" });
      const mVal = String(opts.marginValue);
      for (let i = 0; i < mscIds.length; i += 25) {
        await Promise.all(mscIds.slice(i, i + 25).map((id) => updateMasterStockCard(tid, id, { marginType: opts.marginType!, marginValue: mVal }).catch(() => {})));
      }
    }

    // 2) Kategori/marka terimlerini sitede aç/çöz → ürün-başı map'ler.
    await writeBulkPublishProgress(tid, channelId, { ...base(), current: "Kategori ve markalar hazırlanıyor…" });
    const { catIdByMsc, brandIdByMsc, createdCats, createdBrands } = await applyPlanTerms(c, plan);

    // 3) Genel ayarlar (tüm ürünlere): vergi/öne çıkan/nitelik.
    const baseSettings: PublishSettings = {
      ...BULK_DEFAULTS,
      ...(opts?.taxClass ? { taxClass: opts.taxClass } : {}),
      ...(opts?.featured ? { featured: true } : {}),
      ...(opts?.attributes?.length ? { attributes: opts.attributes } : {}),
    };

    let processed = 0, published = 0, failed = 0;
    const failures: { id: string; reason: string }[] = [];
    let lastWrite = 0;
    const flush = async (force: boolean, current: string | null) => {
      const now = Date.now();
      if (!force && now - lastWrite < 750) return;
      lastWrite = now;
      await writeBulkPublishProgress(tid, channelId, { state: "running", total, processed, published, failed, createdCats, createdBrands, startedAt, finishedAt: null, current, failures });
    };

    const pub1 = async (id: string): Promise<void> => {
      const perCat = catIdByMsc[id];
      const perBrand = brandIdByMsc[id];
      const settings = (perCat || perBrand)
        ? { ...baseSettings, ...(perCat ? { categoryId: perCat } : {}), ...(perBrand ? { brandId: perBrand, brandName: null } : {}) }
        : baseSettings;
      try {
        const r = await publishMscToChannel(tid, id, channelId, settings);
        if (r.ok) published++;
        else { failed++; if (failures.length < 60) failures.push({ id, reason: r.error || "bilinmeyen hata" }); }
      } catch (e) { failed++; if (failures.length < 60) failures.push({ id, reason: (e as Error).message || "beklenmeyen hata" }); }
      processed++;
    };

    for (let i = 0; i < mscIds.length; i += CONCURRENCY) {
      const chunk = mscIds.slice(i, i + CONCURRENCY);
      await Promise.all(chunk.map(pub1));
      await flush(false, chunk[chunk.length - 1] ?? null);
    }

    await writeBulkPublishProgress(tid, channelId, { state: "done", total, processed, published, failed, createdCats, createdBrands, startedAt, finishedAt: Date.now(), current: null, failures });
    return { published, failed };
  } catch (e) {
    // Döngü öncesi/dışı ölümcül hata: paneli terminal "error"a al (spinner takılı kalmasın), sonra fırlat.
    await writeBulkPublishProgress(tid, channelId, { ...base(), state: "error", finishedAt: Date.now(), error: (e as Error).message }).catch(() => {});
    throw e;
  }
}
