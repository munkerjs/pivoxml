"use server";
import { stripUnallowedLinks } from "@/lib/msc/aiLinks";
import { recomputeReprices } from "@/lib/scraper/repriceRun";
import { logAuditEvents, getTcmbRate, getMscFacets, type MscFacets, getMasterStockCard as _getMscForAudit, countMscCards, markPublicationsPendingSync, markPublicationsPendingFields, listSelectedWooPublications, getChannel, bulkSetPublicationManualStock, listManualStockTargets, getAuditLogsByIds, markAuditUndone, getPublication } from "@velocity/db";
import { diffMscPatch } from "@/lib/auditMsc";
import { planMscUndo, planManualStockUndo, lockNameForNameCaseUndo } from "@/lib/auditUndo";
import { limitBlock } from "@/lib/planLimits";
import { listMasterStockCardsPage, listMscCategoryCounts, listAllMscIds, updateMasterStockCard, getMasterStockCard, createMasterStockCard, deleteMasterStockCards, siteDeleteMscs, listSiteDeletedMscIds, restoreMscs, purgeMscs, revertMscsToPool, purgeAllTrash, getFeedProduct, getActiveAiConfigForTenant, updateFeed, applyFeedDiscountSetting, getAnalysisForMsc, saveAnalysis, listPublishedProductLinks, getManualSyncSettings, setManualSyncSettings, listFeedlessPublishedMscIds, findMscBySkuOrBarcode, listChannelsPage, listActivePricingRules, countSiteOnlyManualAdoptions, undoAllSiteOnlyManualAdoptions, bulkSetMscFields, normalizeMscBulkUpdates, listMscsByIdsOrSkus, type ManualSyncSettings, type MscRow, type MscInput, type MscFilters, type MscMarginType, type MscBulkFieldUpdate , propagateFeedToMscs } from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { toPrRules, mscPricingOf, prCtx, syncPublishedPricesFor } from "@/lib/msc/publishCore";
import { applyPricingRules } from "@/lib/msc/pricingRules";
import type { PrRule } from "@/lib/msc/pricingRules";
import { enqueueManualSync } from "@/lib/manualSync/queue";
import { generateText, extractJson, AiFreeExhaustedError } from "@/lib/ai/generate";
import { runProductAnalysis } from "@/lib/ai/productAnalysis";
import { resyncPublishedFull, publishToChannel, siteTrashMscPublications, siteRestoreMscPublications, type PublishSettings, type PublishAttribute } from "./[id]/publishActions";
import { updateMscFromSite } from "../channels/[id]/reconcileActions";
import { saveUploadedImage } from "@/lib/uploads";
import type { DataGridQuery } from "@/components/Common/DataGrid";
import { normalizeSupplierRefreshFields } from "@/lib/msc/supplierRefreshFields";
import { normalizeMscVideos } from "@/lib/msc/videos";

export interface ManualMscInput {
  name: string; sku?: string; barcode?: string; brand?: string; category?: string; unit?: string;
  listPrice?: string; marginValue?: string; vatRate?: string; stock?: number;
}

/** Manuel (feed'siz) ürün kartı oluşturur — form doldurulup KAYDEDİLİNCE çağrılır (boş kart yaratılmaz).
 * published=false → kart İşlem Bekleyenler'e düşer; görsel/açıklama gibi detaylar oradaki formdan tamamlanır.
 * Feed senkronları bu kartlara DOKUNMAZ (kaynağı yok); fiyat motoru + yayınlama aynen çalışır. */
export async function createManualMsc(input: ManualMscInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const name = (input.name ?? "").trim();
  if (!name) return { ok: false, error: "Ürün adı zorunlu." };
  const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı");
  if (lim) return { ok: false, error: lim };
  // Mükerrer kontrolü: aynı SKU veya barkod başka bir üründe varsa engelle (çöplük olmasın).
  const sku = input.sku?.trim() || null;
  const barcode = input.barcode?.trim() || null;
  if (sku || barcode) {
    const dup = await findMscBySkuOrBarcode(tid, sku, barcode);
    if (dup) {
      const which = sku && dup.sku === sku ? `Stok kodu "${sku}"` : `Barkod "${barcode}"`;
      return { ok: false, error: `${which} zaten "${dup.name}" ürününde kayıtlı. Farklı bir değer girin.` };
    }
  }
  const num = (v?: string) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) && n >= 0 ? String(n) : null; };
  try {
    const { id } = await createMasterStockCard(tid, {
      name, sku, barcode,
      brand: input.brand?.trim() || null, category: input.category?.trim() || null, unit: input.unit?.trim() || null,
      listPrice: num(input.listPrice), marginValue: num(input.marginValue), vatRate: num(input.vatRate),
      costCurrency: "TRY", saleCurrency: "TRY", fxRate: "1",
      marginType: "percent", published: false,
      stock: Number.isFinite(input.stock) && (input.stock as number) >= 0 ? Math.floor(input.stock as number) : 0,
    });
    return { ok: true, id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** MSC sil — yayında olanlar silinmez (önce siteden yayından kaldırılmalı). */
/** Çöp kutusuna taşı (soft delete) — yayında olsa bile. 30 gün içinde geri alınabilir, sonra kalıcı silinir. */
export async function deleteMscs(ids: string[]): Promise<{ ok: boolean; deleted?: number; siteRemoved?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  // Panelde çöpe atılan ürün SİTEDE de çöpe gider (WooCommerce çöpü / SmartStore yayından kalkar / pazaryeri stok 0) —
  // eskiden yalnız panelde çöpe gidiyor, sitede fiyatı-stoğu donmuş halde satışta kalıyordu. Geri Al ikisini birlikte geri getirir.
  return siteDeleteMscsAction(ids);
}

/** Siteye giden fiyat/stoku etkileyen alanlar → yayınlar senkron kuyruğuna (drain ≤5 dk). */
const SITE_SYNC_FIELDS = new Set<string>([
  "marginValue", "marginType", "vatRate", "stock", "orderIncrement", "listPrice", "listPriceTry", "costCurrency", "fxRate",
  "discount1", "discount2", "discount3", "discount4", "discount5", "supplierMargin", "extraShipping", "askPriceWhenOutOfStock", "freeShipping",
]);
/** Bekleyen alan olarak işaretlenenler: fiyat-stok aynı kalsa da drain gönderir (içerik alanları yayının
 *  "Güncellenecek Alanlar" ayarına ve PivoSEO kapısına tabidir — publishCore). */
const PENDING_FIELD_KEYS = new Set<string>(["orderIncrement", "weight", "name", "shortDescription", "longDescription", "metaTitle", "metaDescription", "askPriceWhenOutOfStock", "freeShipping", "brand", "metaKeywords", "deliveryDays", "en", "boy", "yukseklik"]);

/** Ücretsiz kargo ön koşulu: ürünlerin yayında olduğu her WooCommerce sitesinde "Ücretsiz Kargo Limiti" ve "Kargo
 *  Ücreti" tanımlı olmalı (feedlerde eşik altı ücret + sepette ücretsiz kargo mantığı bunlara dayanır). Eksik siteler. */
/** TCMB güncel kuru (1 birim döviz = ? TL) — para birimi değiştirme penceresi için. 1 saat süreç içi önbellek. */
const fxCache = new Map<string, { rate: number; at: number }>();
export async function getFxRateAction(code: string): Promise<{ ok: boolean; rate?: number; error?: string }> {
  if (!(await currentTenantId())) return { ok: false, error: "Oturum yok." };
  if (!["USD", "EUR", "GBP"].includes(code)) return { ok: false, error: "Desteklenmeyen para birimi." };
  const hit = fxCache.get(code);
  if (hit && Date.now() - hit.at < 3_600_000) return { ok: true, rate: hit.rate };
  try {
    const rate = await getTcmbRate(code);
    if (!(rate > 0)) return { ok: false, error: "Kur alınamadı." };
    fxCache.set(code, { rate, at: Date.now() });
    return { ok: true, rate };
  } catch { return { ok: false, error: "TCMB kuru alınamadı, biraz sonra tekrar deneyin." }; }
}

async function freeShippingGaps(tid: string, mscIds: string[]): Promise<string[]> {
  const pubs = await listSelectedWooPublications(tid, mscIds);
  const out: string[] = [];
  for (const id of [...new Set(pubs.map((p) => p.channelId))]) {
    const ch = await getChannel(tid, id);
    const fs = ch?.settings?.freeShipping;
    if (!(Number(fs?.threshold) > 0) || !(Number(fs?.cost) > 0)) out.push(ch?.name ?? "Site");
  }
  return out;
}
const freeShippingGapError = (sites: string[]) =>
  `Ücretsiz kargo için şu ${sites.length > 1 ? "sitelerde" : "sitede"} "Ücretsiz Kargo Limiti" ve "Kargo Ücreti" tanımlı olmalı: ${sites.join(", ")}. Siteler > ilgili site > Düzenle'den girin.`;

/** Toplu manuel stok: hedef seçimi için seçili kartların yayın kaydı olan siteleri. */
export async function fetchManualStockTargets(mscIds: string[]): Promise<{ id: string; name: string; pubs: number; withStock: number }[]> {
  const tid = await currentTenantId();
  if (!tid || !mscIds.length) return [];
  return listManualStockTargets(tid, mscIds);
}

/** Toplu manuel stok: seçili kartların seçili sitedeki (ya da tüm sitelerdeki) yayınlarına aynı ek stoğu yazar. */
export async function bulkSetManualStock(mscIds: string[], qty: number, channelId: string | null): Promise<{ ok: boolean; updated?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!mscIds.length) return { ok: false, error: "Ürün seçilmedi." };
  if (!Number.isInteger(qty) || qty < 0) return { ok: false, error: "Manuel stok sıfır veya pozitif tam sayı olmalıdır." };
  try {
    const uid = await currentUserId().catch(() => null);
    const r = await bulkSetPublicationManualStock(tid, mscIds, qty, { channelId, userId: uid });
    return { ok: true, updated: r.updated };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Toplu alan düzenleme: seçili ürünlere birden fazla alanı aynı anda ata (boş = temizle). lock = senkron ezmesin.
 *  Her ürün için Değişiklik Geçmişi'ne (audit) tek tek yansıtılır — tıpkı manuel düzenleme gibi. */
export async function bulkUpdateMscFields(mscIds: string[], updates: MscBulkFieldUpdate[]): Promise<{ ok: boolean; updated?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!mscIds.length) return { ok: false, error: "Ürün seçilmedi." };
  if (!updates.length) return { ok: false, error: "Alan seçilmedi." };
  if (updates.some((u) => u.field === "freeShipping" && String(u.value) === "true")) {
    const gaps = await freeShippingGaps(tid, mscIds);
    if (gaps.length) return { ok: false, error: freeShippingGapError(gaps) };
  }
  try {
    const befores = await listMscsByIdsOrSkus(tid, mscIds, []); // audit diff'i için eski hal
    const r = await bulkSetMscFields(tid, mscIds, updates);
    // Fiyatı/stoğu/sepet adımını etkileyen alanlar → yayınları senkron kuyruğuna işaretle (drain ≤5 dk'da siteye
    // gönderir). Eskiden işaretlenmiyordu: kart değişir, site eski fiyatta kalırdı.
    if (updates.some((u) => SITE_SYNC_FIELDS.has(u.field))) await markPublicationsPendingSync(tid, mscIds).catch(() => 0);
    // Adet artışı / ağırlık: fiyat-stok aynı kalsa da gönderilsin diye bekleyen alan olarak işaretle (drain atlamasın).
    // Ölçü alanları (en/boy/yükseklik) senkronda tek "dimensions" içerik alanıdır.
    const fieldPend = [...new Set(updates.map((u) => u.field as string).filter((f) => PENDING_FIELD_KEYS.has(f)).map((f) => (f === "en" || f === "boy" || f === "yukseklik" ? "dimensions" : f)))];
    if (fieldPend.length) await markPublicationsPendingFields(tid, mscIds, fieldPend).catch(() => 0);
    // Değişiklik Geçmişi (best-effort — güncellemeyi bloklamaz): her ürün için gerçek değişen alanları logla.
    try {
      const { values, lockFields } = normalizeMscBulkUpdates(updates);
      const uid = await currentUserId();
      const events = [] as Parameters<typeof logAuditEvents>[1];
      for (const b of befores) {
        const patch: Record<string, unknown> = { ...values };
        if (lockFields.length) patch.lockedFields = [...new Set([...(b.lockedFields ?? []), ...lockFields])];
        const changes = diffMscPatch(b, patch as Partial<MscInput>);
        if (changes.length) events.push({ userId: uid, action: "msc.update", entity: "msc", entityId: b.id, meta: { name: b.name, changes, bulk: true } });
      }
      if (events.length) await logAuditEvents(tid, events);
    } catch { /* audit loglama hatası işlemi bozmasın */ }
    return { ok: true, updated: r.updated };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** "Siteden Direkt Sil": önce site yayınlarını sitede çöpe atar (Woo trash vb.), sonra ürünü yerel çöpe alır +
 *  deletedFromSite işaretler. Geri alınırsa sitede yeniden yayınlanır. */
export async function siteDeleteMscsAction(ids: string[]): Promise<{ ok: boolean; deleted?: number; siteRemoved?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const site = await siteTrashMscPublications(ids); // best-effort: sitede çöpe at
    const r = await siteDeleteMscs(tid, ids);          // yerel çöp + deletedFromSite=true
    return { ok: true, deleted: r.deleted, siteRemoved: site.removed };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Çöp kutusundan geri al. "Siteden Direkt Sil" ile atılanlar sitede de yeniden yayınlanır. */
export async function restoreMscsAction(ids: string[]): Promise<{ ok: boolean; restored?: number; siteRestored?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const siteIds = await listSiteDeletedMscIds(tid, ids); // sitede de silinmiş olanlar (geri almadan ÖNCE oku)
    let siteRestored = 0;
    if (siteIds.length) { const s = await siteRestoreMscPublications(siteIds); siteRestored = s.restored; }
    const r = await restoreMscs(tid, ids);                 // yerel geri al + deletedFromSite temizle
    return { ok: true, restored: r.restored, siteRestored };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** İşlem Bekleyenler'den "İşleme Al"ı geri al → Bekleme Havuzu'na döndür (feed-kaynaklı + yayınlanmamış). */
export async function revertMscsToPoolAction(ids: string[]): Promise<{ ok: boolean; reverted?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { const r = await revertMscsToPool(tid, ids); return { ok: true, reverted: r.reverted }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Çöp kutusundan KALICI sil (geri alınamaz; yayın kayıtları da silinir). */
export async function purgeMscsAction(ids: string[]): Promise<{ ok: boolean; purged?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { const r = await purgeMscs(tid, ids); return { ok: true, purged: r.purged }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Çöp kutusunu tamamen boşalt — TÜM çöp ürünlerini kalıcı sil. Devralınanların reconcile bağı
 *  FK ile temizlenir → devralma sekmesinde yeniden aday olurlar. */
export async function emptyTrashAction(): Promise<{ ok: boolean; purged?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { const r = await purgeAllTrash(tid); return { ok: true, purged: r.purged }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Bir feed'in "İskonto Kullan" ayarını hızlıca açar + iskontoları kaynaktan MSC'lere geri getirir. */
/** Kart detayı "Fiyat Kuralı Etkisi" kartı için: aktif fiyat kuralları (client-safe PrRule[]). */
export async function getActivePriceRules(): Promise<PrRule[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return toPrRules(await listActivePricingRules(tid));
}

export async function enableFeedDiscounts(feedId: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    await updateFeed(tid, feedId, { discountsEnabled: true });
    await applyFeedDiscountSetting(tid, feedId, true);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function uploadMscImages(formData: FormData): Promise<{ ok: boolean; urls?: string[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, error: "Dosya yok." };
  try {
    const urls: string[] = [];
    for (const f of files) urls.push(await saveUploadedImage(f, "msc"));
    return { ok: true, urls };
  } catch (e) {
    const msg = (e as Error).message;
    return { ok: false, error: msg === "UNSUPPORTED_TYPE" ? "Desteklenmeyen dosya türü." : msg === "FILE_TOO_LARGE" ? "Dosya 5MB'dan büyük." : msg };
  }
}

export async function getSourceImages(mscId: string): Promise<string[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc?.sourceFeedProductId) return [];
  const src = await getFeedProduct(tid, msc.sourceFeedProductId);
  return src?.images ?? [];
}

export interface MscAiContent {
  shortDescription: string; longDescription: string;
  metaTitle: string; metaDescription: string; metaKeywords: string[]; sefUrl: string;
  // #5: AI'nın tahmini fiziksel ölçüleri (biliniyorsa). Boş string = emin değil.
  weight?: string; en?: string; boy?: string; yukseklik?: string;
}
export interface AiFillOptions {
  extraInstructions?: string;
  internalLinks?: { name: string; url: string }[];
  estimateDimensions?: boolean;
  persist?: boolean; // true → üretilen içeriği MSC'ye kaydet + yayındaki sitelere gönder ("Bu strateji ile üret")
  /** Daha önce AI ile doldurulmuş üründe girdi olarak AI metni değil tedarikçinin ORİJİNAL verisi (feed ürünü) kullanılır. */
  useSourceData?: boolean;
  /** Yalnız ücretsiz rota modelleri; kota doluysa ücretli modele geçmez (toplu işlem). */
  freeOnly?: boolean;
}

const AI_SYSTEM = `Sen, e-ticaret için Türkçe içerik üreten uzman bir kıdemli içerik yazarısın. Görevin, verilen ürün için satışa dönük, doğru ve özgün metinler yazmak.

KURALLAR:
- SEO uyumlu: anahtar kelimeleri doğal biçimde, aşırıya kaçmadan yerleştir; başlık ve açıklamalarda arama niyetini karşıla.
- GEO (Generative Engine Optimization) uyumlu: yapay zeka asistanlarının (ChatGPT/Claude/Gemini) bu ürünü ÖNEREBİLMESİ için TEKNİK DETAY şart. Malzeme, boyut/ölçü, kapasite, ağırlık, renk, kullanım alanı, uyumluluk, paket içeriği gibi somut özellikleri net ve yapılandırılmış ver; soru-cevaba uygun, kaynak niteliğinde yaz.
- HUMANIZER: Metin bir insan tarafından yazılmış gibi doğal aksın. Yapay zeka klişelerinden ("dünyasına adım atın", "olmazsa olmaz", "kalitenin adresi", "unutulmaz bir deneyim") KESİNLİKLE kaçın. Robotik, tekrarlı, abartılı pazarlama dili kullanma.
- Uydurma yapma: elindeki bilgiden emin olmadığın teknik özellik/rakam ekleme.
- BAŞLIK HİYERARŞİSİ (SEO/GEO için kritik): Uzun açıklamayı mantıklı bir OUTLINE'a göre kur. Tek bir <h2> ana başlık (ürünün ana anahtar kelimesini içersin), ardından bölümler için hedef anahtar kelimelerle uyumlu <h3> alt başlıklar; gerektiğinde <h4>/<h5>/<h6> ile daha derin alt kırılımlar (ör. teknik özellikler, kullanım, bakım, SSS). Başlıklar boş/janjanlı değil, aranan niyeti karşılayan olsun. Teknik özellikleri <ul><li> veya <table> ile ver. Kısa açıklama 2-3 cümlelik sade bir özet olsun.
- ANAHTAR KELİME VURGUSU: Hem kısa hem uzun açıklama metninde, hedef anahtar kelimelerin İLK geçtiği yeri <b>...</b> ile sarmala (aşırıya kaçma; her anahtar kelime için bir kez yeter).
- Dil: Türkçe. Marka ve model adlarını olduğu gibi koru.
- BAĞLANTI: Metne <a> bağlantısı KOYMA. Yalnız istemde "İÇ LİNKLEME" bölümü varsa ve YALNIZ orada verilen adreslere bağlantı ver; örnek/varsayımsal adres (ornek-site.com, example.com vb.), marka/üretici sitesi veya başka mağaza adresi YASAK.

ÇIKTI: SADECE aşağıdaki anahtarlara sahip geçerli bir JSON döndür, başka hiçbir şey yazma:
{"shortDescription": "<p>...<b>anahtar</b>...</p>", "longDescription": "<h2>...</h2><p>...<b>anahtar</b>...</p><h3>...</h3><ul><li>...</li></ul><h4>Teknik Özellikler</h4><table>...</table>", "metaTitle": "en fazla 60 karakter", "metaDescription": "70-160 karakter", "metaKeywords": ["...","..."], "sefUrl": "kucuk-harf-tireli-slug", "dimensions": {"weight": "kg cinsinden sayı veya boş", "en": "cm veya boş", "boy": "cm veya boş", "yukseklik": "cm veya boş"}}
"dimensions": Ürünün TİPİK fiziksel ölçülerini biliyorsan tahmini olarak doldur (yalnızca sayı, birim yazma); emin değilsen ilgili alanı BOŞ string bırak — asla uydurma.`;

/** AI ile açıklama + SEO üretir. useAnalysis=true ise önce ürün analizini (yoksa üretip kaydeder) strateji olarak kullanır. */
export async function mscAiFill(id: string, useAnalysis = false, opts?: AiFillOptions): Promise<{ ok: boolean; content?: MscAiContent; usedAnalysis?: boolean; synced?: number; error?: string; retryAfterMs?: number; model?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const msc = await getMasterStockCard(tid, id);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const cfg = await getActiveAiConfigForTenant(tid);
  if (!cfg) return { ok: false, error: "Aktif AI modeli/anahtarı tanımlı değil. Araçlar → Entegrasyonlar." };

  // Yeniden doldurmada AI'ın önceki metnini değil tedarikçinin orijinal açıklamasını girdi al (yoksa kartın mevcut metni).
  let srcShort = msc.shortDescription, srcLong = msc.longDescription;
  if (opts?.useSourceData && msc.sourceFeedProductId) {
    const fp = await getFeedProduct(tid, msc.sourceFeedProductId).catch(() => null);
    if (fp) { srcShort = fp.shortDescription ?? srcShort; srcLong = fp.description ?? srcLong; }
  }
  // HTML'i temizle + fazla boşlukları sadeleştir + kırp (uzun açıklamada teknik detay çok olabilir).
  const strip = (s: string, n: number) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const ctx = [
    `Ürün adı: ${msc.name}`,
    msc.brand ? `Marka: ${msc.brand}` : "",
    msc.category ? `Kategori: ${msc.category}` : "",
    msc.sku ? `Stok kodu: ${msc.sku}` : "",
    msc.barcode ? `Barkod: ${msc.barcode}` : "",
    msc.modelNo ? `Model/MPN: ${msc.modelNo}` : "",
    srcShort ? `Mevcut kısa açıklama (referans): ${strip(srcShort, 600)}` : "",
    // Uzun açıklama = tedarikçinin girdiği metin; genelde teknik özellikler/ölçüler burada olur. AI gerçek
    // özellikleri BURADAN alsın (birebir kopyalamadan yeniden yazsın); uydurma engeli sistem prompt'unda.
    srcLong ? `Tedarikçi açıklaması / mevcut uzun açıklama (TEKNİK DETAYLAR burada olabilir — ürünün gerçek özelliklerini buradan çıkar, birebir kopyalama, kendi cümlelerinle yeniden yaz): ${strip(srcLong, 3000)}` : "",
  ].filter(Boolean).join("\n");

  // İstenirse: ürün analizini strateji olarak ekle (yoksa üret + kaydet → sonraki üretimlerde ortak kullanılır).
  let strategy = "";
  try {
    if (useAnalysis) {
      let a = await getAnalysisForMsc(tid, id, msc.sourceFeedProductId ?? null);
      if (!a) {
        const result = await runProductAnalysis(cfg, { name: msc.name, brand: msc.brand, category: msc.category, description: srcLong ?? srcShort, sku: msc.sku }, { freeOnly: opts?.freeOnly });
        await saveAnalysis(tid, { mscId: id, feedProductId: msc.sourceFeedProductId ?? null, result, model: cfg.modelId });
        a = { result } as Awaited<ReturnType<typeof getAnalysisForMsc>>;
      }
      const r = a!.result;
      strategy = [
        "\nSTRATEJİ — bu ürün için yapılmış pazar analizi; içeriği bu stratejiye göre kurgula:",
        r.summary ? `Özet: ${r.summary}` : "",
        r.keywords?.length ? `Hedef anahtar kelimeler: ${r.keywords.join(", ")}` : "",
        r.marketing?.length ? `Pazarlama açıları: ${r.marketing.join("; ")}` : "",
        r.seo?.length ? `SEO önerileri: ${r.seo.join("; ")}` : "",
        r.geo?.length ? `GEO önerileri: ${r.geo.join("; ")}` : "",
        r.humanizer?.length ? `Humanizer kalıpları: ${r.humanizer.join("; ")}` : "",
        r.contentHierarchy?.length ? `Önerilen içerik hiyerarşisi: ${r.contentHierarchy.join(" > ")}` : "",
      ].filter(Boolean).join("\n");
    }
  } catch { /* analiz alınamazsa stratejisiz devam */ }

  // #4: kullanıcının ek talimatları. #9: iç linkleme (yalnız verilen aktif ürün URL'lerine).
  const extra = (opts?.extraInstructions ?? "").trim();
  const extraBlock = extra ? `\n\nKULLANICI EK TALİMATLARI (öncelikli, mutlaka uygula):\n${extra}` : "";
  const links = (opts?.internalLinks ?? []).filter((l) => l.name && l.url);
  const linkBlock = links.length
    ? `\n\nİÇ LİNKLEME (ZORUNLU): Uzun açıklama (longDescription) içinde, aşağıdaki ürünlerin HER BİRİNE en az bir kez tam olarak <a href="URL" target="_blank">ürün adı</a> biçiminde iç link ver. Linkleri doğal, bağlamsal cümlelere yerleştir (ör. "…konusunda X ürünümüzü de inceleyebilirsiniz"). SADECE aşağıdaki URL'leri kullan, başka link uydurma. Ürünler:\n${links.map((l) => `- ${l.name} → ${l.url}`).join("\n")}`
    : "";

  try {
    const raw = await generateText(cfg, AI_SYSTEM, `Aşağıdaki ürün için içerikleri üret:\n\n${ctx}${strategy}${extraBlock}${linkBlock}`, useAnalysis ? 3600 : 2800, { feature: "product-content", freeOnly: opts?.freeOnly });
    const c = extractJson<Partial<MscAiContent> & { dimensions?: { weight?: string; en?: string; boy?: string; yukseklik?: string } }>(raw);
    const dim = c.dimensions ?? {};
    const content: MscAiContent = {
      // AI verilmeyen adrese bağlantı uydurabiliyor (ornek-site.com) → yalnız seçilen iç bağlantılar kalır.
      shortDescription: stripUnallowedLinks(String(c.shortDescription ?? ""), links.map((l) => l.url)).html,
      longDescription: stripUnallowedLinks(String(c.longDescription ?? ""), links.map((l) => l.url)).html,
      metaTitle: String(c.metaTitle ?? ""), metaDescription: String(c.metaDescription ?? ""),
      metaKeywords: Array.isArray(c.metaKeywords) ? c.metaKeywords.map(String) : [], sefUrl: String(c.sefUrl ?? ""),
      weight: String(dim.weight ?? ""), en: String(dim.en ?? ""), boy: String(dim.boy ?? ""), yukseklik: String(dim.yukseklik ?? ""),
    };
    let synced: number | undefined;
    if (opts?.persist) {
      // İçeriği MSC'ye kaydet + ilgili alanları kilitle (feed senkronu ezmesin) + yayındaki sitelere gönder.
      const lockKeys = ["shortDescription", "longDescription", "metaTitle", "metaDescription", "metaKeywords", "sefUrl"];
      const locked = Array.from(new Set([...(msc.lockedFields ?? []), ...lockKeys]));
      await updateMasterStockCard(tid, id, {
        shortDescription: content.shortDescription || null, longDescription: content.longDescription || null,
        metaTitle: content.metaTitle || null, metaDescription: content.metaDescription || null,
        metaKeywords: content.metaKeywords, sefUrl: content.sefUrl || null, lockedFields: locked, aiFilledAt: new Date(),
      });
      const sync = await resyncPublishedFull(id);
      synced = sync.updated;
    }
    return { ok: true, usedAnalysis: useAnalysis, content, synced };
  } catch (e) {
    if (e instanceof AiFreeExhaustedError) return { ok: false, retryAfterMs: e.retryAfterMs, error: e.message };
    return { ok: false, error: "AI içerik üretilemedi: " + (e as Error).message };
  }
}

/** #9: İç link verilebilecek YAYINLANMIŞ ürünler (aktif Woo yayını olanlar). URL = mağaza/?p=<wooId> (404-güvenli). */
export async function listLinkableProducts(excludeId?: string): Promise<{ id: string; name: string; url: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const all = await listPublishedProductLinks(tid);
  return excludeId ? all.filter((p) => p.id !== excludeId) : all;
}

/** shuffleSeed: "vitrin sıralaması" seed'i (Yayınlanan Ürünler). Sayfa açılışında sunucuda üretilir;
 *  sayfalar arası aynı kalsın diye grid her istekte AYNI seed'i geri gönderir. Bkz. MscPageQuery. */
export async function fetchMscPage(q: DataGridQuery, filters?: MscFilters, shuffleSeed?: string): Promise<{ rows: MscRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listMasterStockCardsPage(tid, {
    pageIndex: q.pageIndex, pageSize: q.pageSize, sort: q.sorting[0], sorts: q.sorting, search: q.globalFilter || undefined, filters, shuffleSeed,
  });
}

/** Grid "Eşleşen tümünü seç" — filtreye + aramaya uyan TÜM MSC id'leri (sayfa değil), 50k tavanla. */
export async function fetchMscIdsAll(filters: MscFilters, search?: string): Promise<{ ids: string[]; capped: boolean }> {
  const tid = await currentTenantId();
  if (!tid) return { ids: [], capped: false };
  const ids = await listAllMscIds(tid, filters, search || undefined, { limit: 50_000 });
  return { ids, capped: ids.length >= 50_000 };
}

/** Gridde gösterilen KDV-dahil satış fiyatı (kâr + tüm-site fiyat kuralları + KDV) — MscGrid "Satış Fiyatı" ile AYNI formül. */
function gridIncPrice(card: MscRow, rules: PrRule[]): number {
  const exVat = applyPricingRules(mscPricingOf(card).saleExVatTRY, prCtx(card), rules).finalExVat;
  return exVat * (1 + (parseFloat(card.vatRate ?? "") || 0) / 100);
}

/**
 * Manuel Ürünler gridinde çift tıkla düzenleme: KDV-dahil net satış fiyatı ve/veya stok.
 * - Fiyat: girilen KDV-dahil fiyatı VERECEK ham liste fiyatı (maliyet) ikili aramayla bulunur — marj tipi/değeri,
 *   iskontolar, tedarikçi marjı, KDV ve fiyat kuralları aynen korunur; grid ve sitede aynı formül.
 * - Kaydedince yayındaki sitelere HEMEN gönderilir; yalnız düzenlenen alan (fiyat düzenlemesi stoğu, stok düzenlemesi
 *   fiyatı ezmez). Değişiklik Geçmişi'ne yazılır (updateMsc).
 */
export async function inlineEditManualMsc(id: string, edit: { incPrice?: number; stock?: number; expectedStock?: number }): Promise<{ ok: boolean; error?: string; listPrice?: string; incPrice?: number; sites?: number; failed?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const card = await getMasterStockCard(tid, id);
  if (!card) return { ok: false, error: "Ürün bulunamadı." };
  if (card.feedId || card.sourceFeedProductId) return { ok: false, error: "Bu ürün bir tedarikçi XML'ine bağlı; fiyat/stok feed'den gelir. Ürün detayından düzenleyin." };
  const patch: Partial<MscInput> = {};
  const fields: ("price" | "stock")[] = [];
  let incPrice: number | undefined;
  if (edit.incPrice !== undefined) {
    const target = Number(edit.incPrice);
    if (!Number.isFinite(target) || target <= 0) return { ok: false, error: "Geçerli bir satış fiyatı girin." };
    if ((parseFloat(card.repricePrice ?? "") || 0) > 0) return { ok: false, error: "Bu üründe otomatik fiyatlama (rakip takibi) etkin; sitedeki fiyatı o belirliyor. Önce otomatik fiyatlamayı kapatın." };
    const rules = toPrRules(await listActivePricingRules(tid));
    const at = (lp: number) => gridIncPrice({ ...card, listPrice: String(lp) }, rules);
    // Fiyat ham fiyata göre artan → ikili arama. Üst sınırı hedefi aşana kadar büyüt.
    let lo = 0, hi = Math.max(target, 1);
    for (let i = 0; i < 40 && at(hi) < target; i++) hi *= 2;
    if (at(hi) < target) return { ok: false, error: "Bu fiyat mevcut marj/kural ayarlarıyla hesaplanamıyor." };
    for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (at(mid) < target) lo = mid; else hi = mid; }
    const lp = Number(hi.toFixed(4));
    if (Math.abs(at(lp) - target) > 0.01) return { ok: false, error: `Bu fiyat tam tutturulamıyor (en yakın ${at(lp).toFixed(2)} ₺) — sabit marj/fiyat kuralı olabilir.` };
    patch.listPrice = String(lp);
    incPrice = Number(at(lp).toFixed(2));
    fields.push("price");
  }
  if (edit.stock !== undefined) {
    const st = Number(edit.stock);
    if (!Number.isInteger(st) || st < 0) return { ok: false, error: "Stok sıfır veya pozitif tam sayı olmalı." };
    patch.stock = st;
    fields.push("stock");
  }
  if (!fields.length) return { ok: false, error: "Değişiklik yok." };
  const saved = await updateMsc(id, patch, edit.stock !== undefined ? edit.expectedStock : undefined);
  if (!saved.ok) return { ok: false, error: saved.error };
  const r = await syncPublishedPricesFor(tid, id, "manual", undefined, undefined, fields).catch((e: Error) => ({ ok: false, updated: 0, failed: 1, checked: 0, error: e.message }));
  // Bir sitede gönderilemediyse değişiklik kaybolmasın: senkron sırasına al (drain ≤5 dk'da yeniden dener).
  if (r.failed) await markPublicationsPendingSync(tid, [id]).catch(() => 0);
  return { ok: true, listPrice: patch.listPrice ?? undefined, incPrice, sites: r.updated, failed: r.failed };
}

export async function updateMsc(id: string, patch: Partial<MscInput>, expectedStock?: number): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  if (patch.freeShipping === true) {
    const gaps = await freeShippingGaps(tid, [id]);
    if (gaps.length) return { ok: false, error: freeShippingGapError(gaps) };
  }
  // Videolar istemciden gelir → yalnız doğrulanmış YouTube kimliği / kendi yüklediğimiz dosya yolu yazılır.
  if (patch.videos !== undefined) patch = { ...patch, videos: normalizeMscVideos(patch.videos) };
  const before = await _getMscForAudit(tid, id); // audit diff'i için eski hali oku
  try { await updateMasterStockCard(tid, id, patch, expectedStock); }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Ürün kaydedilemedi." }; }
  // Rakip otomatik fiyatı kartın fiyatına göre (marj, iskonto, ekstra kâr, kapsam) hemen yeniden hesaplanır — eski otomatik
  // fiyat sitede takılı kalmasın. Takipte olmayan kartta hiçbir şey yapmaz.
  try { await recomputeReprices(tid, [id]); } catch { /* sonraki çekimde toparlar */ }
  // Değişiklik Geçmişi (best-effort — kaydetme akışını bloklamaz).
  try {
    if (before) {
      const changes = diffMscPatch(before, patch);
      if (changes.length) {
        const uid = await currentUserId();
        await logAuditEvents(tid, [{ userId: uid, action: "msc.update", entity: "msc", entityId: id, meta: { name: before.name, changes } }]);
      }
    }
  } catch { /* loglama hatası kaydı engellemesin */ }
  return { ok: true };
}

/**
 * "Tedarikçiden Anında Güncelle" — tek ürünü kaynak feed'den (son çekim) TAZELE + siteye ZORLA gönder.
 * Feed senkronu yalnız MSC-DEĞİŞTİĞİNDE siteye push eder; sitedeki manuel/hata kaynaklı eksikliği
 * (ör. silinmiş görsel) görmez. Bu buton MSC'yi feed'den yeniler ve içeriği (görsel dahil) koşulsuz basar.
 */
export async function refreshFromSupplier(id: string, requestedFields?: string[]): Promise<{ ok: boolean; synced?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const msc = await getMasterStockCard(tid, id);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  if (!msc.feedId || !msc.sourceFeedProductId) return { ok: false, error: "Bu ürün bir tedarikçi feed'ine bağlı değil (manuel ürün)." };
  const fields = normalizeSupplierRefreshFields(requestedFields);
  if (!fields.length) return { ok: false, error: "Güncellenecek en az bir alan seçin." };
  try {
    // 1) Kaynak feed ürününü MSC'ye yalnız seçilen alanlarla uygula — kilitli alanlara dokunmaz.
    await propagateFeedToMscs(tid, msc.feedId, id, fields);
    // 2) Siteye bu işlemde seçilen ve o platformda desteklenen alanları zorla gönder.
    // İskonto seçimi yeni hesaplanan fiyatı etkilediği için fiyat gönderimine de izin verir.
    const sync = await resyncPublishedFull(id, true, fields);
    // Push BAŞARISIZ olsa bile "başarılı" dememeli (buton zaten kırık galeriyi kurtarmak için basılıyor).
    if (sync.failed > 0) return { ok: false, synced: sync.updated, error: `${sync.failed} sitede güncelleme başarısız (site erişilemez / API anahtarı?).` };
    return { ok: true, synced: sync.updated };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Yayınlanan Ürünler gridinde çift-tık ile hızlı marj düzenleme: marj tipi+değerini güncelle + yayındaki
 *  sitelere yeni fiyatı gönder. Detay sayfasına girmeden kâr yönetimi. */
export async function updateMscMargin(id: string, marginType: MscMarginType, marginValue: number): Promise<{ ok: boolean; updated?: number; error?: string }> {
  const r = await updateMsc(id, { marginType, marginValue: String(Number.isFinite(marginValue) ? marginValue : 0) });
  if (!r.ok) return r;
  try { const s = await resyncPublishedFull(id); return { ok: true, updated: s.updated }; }
  catch { return { ok: true }; }
}

// ————————————— Feed'siz (manuel + devralınan) ürünler için otomatik senkron ayarı —————————————
// Kaynak biziz: fiyat/stok bizde; cron ile sitelere + pazaryerlerine push edilir (worker: manual-sync).

export async function getManualSync(): Promise<ManualSyncSettings> {
  const tid = await currentTenantId();
  if (!tid) return { cron: null, enabled: false, lastRunAt: null };
  return getManualSyncSettings(tid);
}

export async function saveManualSync(cron: string, enabled: boolean): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const c = (cron || "").trim();
  await setManualSyncSettings(tid, { cron: c || null, enabled: enabled && !!c && c !== "manual" });
  return { ok: true };
}

/** "Şimdi Senkronla": feed'siz yayınlı ürünleri hemen kuyruğa atar (worker işler). */
export async function runManualSyncNow(): Promise<{ ok: boolean; queued?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ids = await listFeedlessPublishedMscIds(tid);
  if (ids.length === 0) return { ok: true, queued: 0 };
  await enqueueManualSync({ tenantId: tid, trigger: "manual" });
  return { ok: true, queued: ids.length };
}

// ————————————— Toplu işlemler (Manuel Ürünler grid seçimi) —————————————

/** Toplu yayın hedefleri: yalnız SİTE kanalları (WooCommerce/SmartStore). Pazaryeri per-ürün kurulum ister. */
export async function listPublishTargets(): Promise<{ id: string; name: string; type: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100, kind: "site" });
  return rows.filter((c) => c.status).map((c) => ({ id: c.id, name: c.name, type: c.type }));
}

const BULK_PUBLISH_DEFAULTS: PublishSettings = {
  taxClass: "", brandId: null, brandName: null, categoryId: null, categoryName: null,
  manualStock: undefined, featured: false, saleEnabled: false, salePercent: "", saleFrom: "", saleTo: "",
  externalSku: null, quantityUnitId: null, taxCategoryId: null, updateFields: null,
};

/**
 * Seçili ürünleri bir siteye toplu yayınlar (ad/açıklama/fiyat/stok/görsel = MSC).
 * opts.marginType+marginValue: Ekstra Kâr — yayından ÖNCE seçili kartlara uygulanır (fiyat yansısın).
 * opts.categoryName: tüm ürünler bu kategoriye (sitede yoksa oluşturulur); catIdByMsc (term id) önceliklidir.
 */
export async function bulkPublishManual(
  mscIds: string[], channelId: string, catIdByMsc?: Record<string, number>,
  opts?: { marginType?: MscMarginType; marginValue?: number; categoryName?: string; categoryId?: number; brandId?: number; brandName?: string; taxClass?: string; featured?: boolean; attributes?: PublishAttribute[]; brandIdByMsc?: Record<string, number> },
): Promise<{ ok: boolean; published: number; failed: number; failures?: { id: string; reason: string }[]; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, published: 0, failed: 0, error: "Oturum yok." };
  if (!mscIds.length || !channelId) return { ok: false, published: 0, failed: 0, error: "Ürün/kanal seçilmedi." };
  // SmartStore toplu yayına KAPALI (istek): SmartStore ürünleri müşterinin KENDİ kataloğu — SKU ile eşleşir ve
  // SEO/URL hassastır (SmartStore her save'de slug'ı addan yeniden üretir). Toplu "oluştur/yayınla" modeli buna
  // uymaz → SmartStore için ürün detayındaki SmartStore yayınını kullan. UI de smartstore hedefi göstermez.
  const { rows: siteRows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100, kind: "site" });
  if (siteRows.find((r) => r.id === channelId)?.type === "smartstore") {
    return { ok: false, published: 0, failed: 0, error: "Toplu yayın SmartStore'da kullanılamaz — ürün detayındaki SmartStore yayınını kullanın." };
  }
  // Ekstra Kâr (marj) verildiyse yayından ÖNCE seçili kartlara uygula → yayınlanan fiyat yeni marjı yansıtır.
  // marginType bulk-alan mekanizmasında yok (yalnız marginValue), o yüzden updateMasterStockCard ile (10'lu paralel).
  if (opts?.marginType && Number.isFinite(opts.marginValue)) {
    const mVal = String(opts.marginValue);
    for (let i = 0; i < mscIds.length; i += 10) {
      await Promise.all(mscIds.slice(i, i + 10).map((id) => updateMasterStockCard(tid, id, { marginType: opts.marginType!, marginValue: mVal }).catch(() => {})));
    }
  }
  // Kategori: id verildiyse KESİN eşleşme (aynı isimli farklı-parent kategorilerde doğru term), yoksa
  // ada göre (publishToChannel ensureWooCategory ile çözer), o da yoksa ürünün kendi kategorisi.
  const baseSettings: PublishSettings = {
    ...BULK_PUBLISH_DEFAULTS,
    ...(opts?.categoryId ? { categoryId: opts.categoryId, categoryName: opts.categoryName ?? null }
      : opts?.categoryName ? { categoryName: opts.categoryName } : {}),
    // Marka: id verildiyse o siteye ürünü seçilen markayla ekler (kanalda marka seçtirme).
    ...(opts?.brandId ? { brandId: opts.brandId, brandName: opts.brandName ?? null } : {}),
    // WooCommerce gereklilikleri: vergi sınıfı + öne çıkan (seçildiyse; boşsa varsayılan).
    ...(opts?.taxClass ? { taxClass: opts.taxClass } : {}),
    ...(opts?.featured ? { featured: true } : {}),
    // Basit ürün nitelikleri (global nitelik + seçili terimler) — seçildiyse tüm ürünlere uygulanır.
    ...(opts?.attributes?.length ? { attributes: opts.attributes } : {}),
  };
  let published = 0, failed = 0;
  // NEDENİ topla: eskiden sessizce yalnız sayı dönüyordu ("5 başarısız") → satıcı NEDEN olduğunu
  // bilemiyordu. Her başarısız ürünün sebebini biriktir, çağıran özetleyip göstersin.
  const failures: { id: string; reason: string }[] = [];
  // PARALEL yayınla (5'li eşzamanlı): seri döngü çok üründe dakikaları buluyor ve mağaza-kurucu
  // fazını nginx 300s'ye takıyordu. Eşzamanlılık düşük tutulur ki zayıf WP hostları boğulmasın.
  const CONCURRENCY = 5;
  const pub1 = async (id: string): Promise<{ ok: true } | { ok: false; id: string; reason: string }> => {
    // Ürün-başına kategori/marka ataması varsa TERM ID ile yayınla (isim değil — aynı isimli farklı-parent
    // kategorilerde yanlış term'e gitmesini önler). Yoksa publishToChannel MSC'nin kendi kategorisine düşer.
    const perCat = catIdByMsc?.[id];
    const perBrand = opts?.brandIdByMsc?.[id];
    const settings = (perCat || perBrand)
      ? { ...baseSettings, ...(perCat ? { categoryId: perCat } : {}), ...(perBrand ? { brandId: perBrand, brandName: null } : {}) }
      : baseSettings;
    try {
      const r = await publishToChannel(id, channelId, settings);
      return r.ok ? { ok: true } : { ok: false, id, reason: (r as { error?: string }).error || "bilinmeyen hata" };
    } catch (e) { return { ok: false, id, reason: (e as Error).message || "beklenmeyen hata" }; }
  };
  for (let i = 0; i < mscIds.length; i += CONCURRENCY) {
    const results = await Promise.all(mscIds.slice(i, i + CONCURRENCY).map(pub1));
    for (const r of results) {
      if (r.ok) { published++; } else { failed++; failures.push({ id: r.id, reason: r.reason }); }
    }
  }
  return { ok: true, published, failed, failures };
}

/** Seçili (feed'siz) ürünleri sitedeki güncel bilgiyle toplu günceller (bağlı Woo yayınından). */
export async function bulkUpdateFromSite(mscIds: string[]): Promise<{ ok: boolean; updated: number; failed: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, updated: 0, failed: 0, error: "Oturum yok." };
  if (!mscIds.length) return { ok: false, updated: 0, failed: 0, error: "Ürün seçilmedi." };
  let updated = 0, failed = 0;
  for (const id of mscIds) {
    try { const r = await updateMscFromSite(id); if (r.ok) updated++; else failed++; }
    catch { failed++; }
  }
  return { ok: true, updated, failed };
}

/** Site-devralınan manuel ürün sayısı (Manuel Ürünler > "Devralınanları Geri Al" butonu için). */
export async function getManualAdoptCount(): Promise<number> {
  const tid = await currentTenantId();
  if (!tid) return 0;
  try { return await countSiteOnlyManualAdoptions(tid); } catch { return 0; }
}

/** TÜM kanallardaki site-devralınan manuel ürünleri toplu geri al (yanlış KDV/kategoriyi telafi için).
 *  Elle oluşturulan manuel ürünlere ve havuz-eşleşmeli devralmalara dokunmaz. */
export async function undoAllManualAdoptions(): Promise<{ ok: boolean; removedMscs?: number; removedPublications?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const r = await undoAllSiteOnlyManualAdoptions(tid);
    return { ok: true, removedMscs: r.removedMscs, removedPublications: r.removedPublications };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Filtre panelindeki kategori ağacı: o anki süzgece uyan kartların kategori metinleri + adetleri. */
export async function fetchMscCategoryCounts(filters: MscFilters): Promise<{ category: string; count: number }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listMscCategoryCounts(tid, filters ?? {});
}

/** Ürün seçici popup'ları için filtre seçenekleri (tedarikçi/marka/KDV/kanal…), Yayınlanan Ürünler ile aynı. */
export async function fetchMscFacets(): Promise<MscFacets | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getMscFacets(tid);
}

export interface UndoResult { ok: boolean; undone: number; partial: number; skipped: number; details: string[]; error?: string }

/** Değişiklik Geçmişi > Geri al (tek / toplu). Yalnız ürün güncelleme ve manuel ek stok kayıtları.
 *  Kayıtlar EN YENİDEN eskiye işlenir (aynı kartta art arda değişiklikler sırayla geri döner); her alan, kayıttan
 *  sonra değişmemişse geri yazılır — sonradan değişen alan atlanır. Geri alma da geçmişe "Geri Alma" olarak yazılır
 *  ve fiyat/stok/içerik değişikliği sitelere senkron sırasıyla (≤5 dk) gider. */
export async function undoAuditEntries(ids: string[]): Promise<UndoResult> {
  const res: UndoResult = { ok: true, undone: 0, partial: 0, skipped: 0, details: [] };
  const tid = await currentTenantId();
  if (!tid) return { ...res, ok: false, error: "Oturum yok." };
  const uid = await currentUserId().catch(() => null);
  const rows = await getAuditLogsByIds(tid, ids.slice(0, 500));
  for (const row of rows) {
    const name = row.meta?.name ?? "Ürün";
    const skip = (why: string) => { res.skipped++; if (res.details.length < 30) res.details.push(`${name}: ${why}`); };
    if (row.meta?.undoneAt) { skip("zaten geri alınmış"); continue; }
    if (row.entity !== "msc" || !row.entityId) { skip("bu kayıt türü geri alınamaz"); continue; }
    const changes = row.meta?.changes ?? [];
    try {
      if (row.action === "msc.manual-stock") {
        let done = 0;
        for (const c of changes) {
          const channelId = c.field.slice("manualStock:".length);
          const pub = channelId ? await getPublication(tid, row.entityId, channelId) : null;
          const p = planManualStockUndo(c, pub?.manualStock ?? null);
          if ("reason" in p) { skip(`${c.label} — ${p.reason}`); continue; }
          await bulkSetPublicationManualStock(tid, [row.entityId], p.qty, { channelId: p.channelId, userId: uid });
          done++;
        }
        if (done) { res.undone++; await markAuditUndone(tid, row.id); }
        continue;
      }
      if (row.action !== "msc.update") { skip("bu kayıt türü geri alınamaz"); continue; }
      const card = await getMasterStockCard(tid, row.entityId);
      if (!card || card.deletedAt) { skip("ürün bulunamadı"); continue; }
      const plan = lockNameForNameCaseUndo(planMscUndo(changes, card), row.meta?.source, card);
      if (plan.patch.freeShipping === true && (await freeShippingGaps(tid, [card.id])).length) {
        delete plan.patch.freeShipping; plan.applied = plan.applied.filter((l) => l !== "freeShipping");
        plan.skipped.push({ label: "Ücretsiz kargo", reason: "ürünün kargo bilgisi eksik" });
      }
      if (!Object.keys(plan.patch).length) { skip(plan.skipped.map((s) => `${s.label} (${s.reason})`).join(", ") || "değişiklik yok"); continue; }
      await updateMasterStockCard(tid, card.id, plan.patch);
      try { await recomputeReprices(tid, [card.id]); } catch { /* sonraki çekimde toparlar */ }
      const fields = Object.keys(plan.patch);
      if (fields.some((f) => SITE_SYNC_FIELDS.has(f))) await markPublicationsPendingSync(tid, [card.id]).catch(() => 0);
      const pend = [...new Set(fields.filter((f) => PENDING_FIELD_KEYS.has(f)).map((f) => (f === "en" || f === "boy" || f === "yukseklik" ? "dimensions" : f)))];
      if (pend.length) await markPublicationsPendingFields(tid, [card.id], pend).catch(() => 0);
      const audit = diffMscPatch(card, plan.patch);
      if (audit.length) await logAuditEvents(tid, [{ userId: uid, action: "msc.restore", entity: "msc", entityId: card.id, meta: { name: card.name, changes: audit, note: "Değişiklik Geçmişi'nden geri alındı" } }]).catch(() => {});
      await markAuditUndone(tid, row.id);
      if (plan.skipped.length) { res.partial++; if (res.details.length < 30) res.details.push(`${name}: atlandı — ${plan.skipped.map((s) => `${s.label} (${s.reason})`).join(", ")}`); }
      else res.undone++;
    } catch (e) { skip((e as Error).message); }
  }
  return res;
}
