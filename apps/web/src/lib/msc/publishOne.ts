import { getExcelOfferForPublication, getMscColorRow, findVariantParentForMsc } from "@velocity/db";
import { colorMeta } from "../colorVariants/push";
import { applyExcelOffer, excelOfferMeta, requireExcelOfferSupport } from "../excelManagement/runtime";
// WooCommerce yayın-OLUŞTUR çekirdeği — WORKER-GÜVENLİ (relative import, "use server" YOK, currentTenantId YOK).
// publishToChannel (request-scoped server action) yalnız SmartStore dalını tutar; Woo dalını buraya delege eder.
// Arka-plan toplu yayın (bulkPublish worker) da bunu doğrudan çağırır. tid AÇIKÇA geçilir.
//
// NOT: Mantık publishActions.publishToChannel'ın Woo yolundan BİREBİR taşındı; davranış korunmalı (canlı yayın
// yolu). Değişen tek şey: tid parametre, kanal SmartStore/pazaryeri ise reddet (bulk yalnız WooCommerce).
import {
  getChannelCredentials, getChannel, getMasterStockCard, getFeedProduct, listCustomFields, getSupplier,
  upsertPublication, getPublication, setPublicationResult, completePublicationSync, bumpPublicationSyncAttempt, listActivePricingRules, insertSyncLogs,
  type ChannelCredentials, type MscRow,
} from "@velocity/db";
import { wooRequest, wpV2Request, wooSideloadImages } from "../woo/client";
import { requireAskPriceSupport } from "./askPrice";
import { channelSeoPlugin } from "../channels/seoPlugin";
import { contentPolicyFor, restrictForPivoseo, PIVOSEO_SKIP_META } from "../channels/pivoseo";
import { noteProductsChanged } from "../siteFeeds/notify";
import { wooSeoMeta } from "./seoMeta";
import { customFieldMeta } from "./customFieldMeta";
import { toPrRules, channelExVatPrice, channelStock, fieldGate, toAbsoluteImage, saleFields, makerBrand, wooBrandTermId, cardGtin } from "./publishCore";
import { personalizationMetaFor } from "../personalization/schema";
import { bulkOrderMetaFor } from "../bulkOrder/schema";
import { isMarketplace } from "../marketplace/registry";
import type { PublishSettings } from "./publishTypes";
import { normalizeMscVideos, videosHash, VIDEO_META } from "./videos";
import { resolveSiteVideos, type SiteVideosResult } from "./videoPush";
import { categoryPath, pickExistingCategories, type WooCat } from "./categoryPath";

export async function errMsg(res: Response): Promise<string> {
  let m = `HTTP ${res.status}`;
  try {
    const j = await res.json();
    if (j?.message) m = String(j.message);
    // WooCommerce SKU çakışmasında hangi kaydın SKU'yu tuttuğunu söyler (resource_id) → teşhis/onarım için mesaja ekle.
    const rid = j?.data?.resource_id;
    if (rid != null && String(rid) !== "0" && /^\d+$/.test(String(rid))) m += ` [kayıt #${rid}]`;
    if (j?.code && !m.includes(String(j.code))) m += ` (${j.code})`;
  } catch { /* */ }
  return m;
}

/** Woo'da kategoriyi ADIYLA bul; yoksa oluştur. Yayın anında ürün→kategori atamasını sağlar.
 *  Bulunamaz/oluşturulamazsa null (kategori atlanır, yayın yine sürer). */
export async function ensureWooCategory(c: ChannelCredentials, name: string): Promise<number | null> {
  const q = name.trim();
  if (!q) return null;
  try {
    const r = await wooRequest(c, `/products/categories?search=${encodeURIComponent(q)}&per_page=100`);
    if (r.ok) {
      const arr = (await r.json()) as { id?: number; name?: string }[];
      const norm = (x: string) => x.toLocaleLowerCase("tr").trim();
      const hit = arr.find((t) => norm(t.name ?? "") === norm(q));
      if (hit?.id) return hit.id;
    }
    // Yoksa oluştur. Yarış/duplike durumunda Woo "term_exists" + mevcut id döndürür.
    const cr = await wooRequest(c, "/products/categories", { method: "POST", body: JSON.stringify({ name: q }) });
    const j = (await cr.json().catch(() => ({}))) as { id?: number; data?: { resource_id?: number } };
    if (cr.ok && j.id) return j.id;
    if (j.data?.resource_id) return j.data.resource_id; // term_exists → mevcut id
  } catch { /* kategori atanamadı; yayın bozulmasın */ }
  return null;
}

/**
 * Çok parçalı kategori ("A,B,C" / "A > B > C"; feed'de sıra tutarsız olabilir) → parçaları sitedeki MEVCUT kategorilerle ada
 * göre eşle ve hepsini ata (`pickExistingCategories`). Eskiden ad tek düz kategori sayılıyordu: kart kaydedilince ürünün
 * sitedeki düzgün kategorileri "Ciltleme Ürünleri,Ciltleme Makinası,Laminasyon Makinası" adlı TEK kategoriyle eziliyordu
 * (faksfotokopi'de 121 düz kategori). Hiçbir parça sitede yoksa verilen sırayla ağaç kurulur (kök → yaprak).
 * Tek parçalı adda eski davranış (ada göre bul/oluştur).
 */
export async function ensureWooCategoryPath(c: ChannelCredentials, name: string): Promise<number[]> {
  const parts = categoryPath(name);
  if (parts.length <= 1) { const id = parts[0] ? await ensureWooCategory(c, parts[0]) : null; return id ? [id] : []; }
  const cands: WooCat[] = [];
  for (const part of parts) {
    try {
      const r = await wooRequest(c, `/products/categories?search=${encodeURIComponent(part)}&per_page=100`);
      if (r.ok) for (const t of (await r.json()) as { id?: number; name?: string; parent?: number }[]) if (t.id) cands.push({ id: Number(t.id), name: String(t.name ?? ""), parent: Number(t.parent ?? 0) });
    } catch { /* bu parça aranamadı */ }
  }
  const found = pickExistingCategories(parts, cands);
  if (found.length) return found;
  const ids: number[] = [];
  let parent = 0;
  for (const part of parts) {
    let id: number | null = null;
    try {
      const cr = await wooRequest(c, "/products/categories", { method: "POST", body: JSON.stringify({ name: part, parent }) });
      const j = (await cr.json().catch(() => ({}))) as { id?: number; data?: { resource_id?: number } };
      id = cr.ok && j.id ? j.id : j.data?.resource_id ?? null;
    } catch { /* bu düzey oluşturulamadı */ }
    if (!id) break;
    ids.push(id);
    parent = id;
  }
  return ids;
}

/**
 * MSC'yi bir WooCommerce sitesine yayınlar (oluştur/güncelle). tid AÇIKÇA verilir → worker'dan çağrılabilir.
 * SmartStore/pazaryeri kanalları REDDEDİLİR (bunlar publishToChannel / publishToMarketplace hatlarında).
 */
export async function publishMscToChannel(tid: string, mscId: string, channelId: string, s: PublishSettings): Promise<{ ok: boolean; error?: string; wooProductId?: number }> {
  const c = await getChannelCredentials(tid, channelId);
  if (!c) return { ok: false, error: "Site bulunamadı." };
  if (c.type === "smartstore" || isMarketplace(c.type)) return { ok: false, error: "Bu çekirdek yalnız WooCommerce içindir." };
  if (c.purpose === "affiliate") return { ok: false, error: "Bu site bir affiliate sitesi; e-ticaret ürünü yayınlanamaz (Affiliate Marketing > Siteler)." };
  let msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };

  // Ayarları kaydet.
  // Önceki yayın ayarları: "Öne Çıkan"/vergi sınıfı DEĞİŞTİYSE mevcut ürüne de gönderilir (aşağıda).
  const prevPublication = await getPublication(tid, mscId, channelId).catch(() => null);
  try {
    const savedPublication = s.transientUpdateFields ? prevPublication : null;
    await upsertPublication(tid, {
      mscId, channelId, taxClass: s.taxClass, brandId: s.brandId, brandName: s.brandName,
      categoryId: s.categoryId, categoryName: s.categoryName, manualStock: s.manualStock, expectedManualStock: s.expectedManualStock, auditUserId: s.actorUserId ?? null, featured: s.featured,
      externalSku: s.externalSku ?? null, quantityUnitId: s.quantityUnitId ?? null, taxCategoryId: s.taxCategoryId ?? null,
      updateFields: s.transientUpdateFields ? (savedPublication?.updateFields ?? null) : (s.updateFields ?? null),
      saleEnabled: s.saleEnabled, salePercent: s.salePercent || null,
      saleFrom: s.saleFrom ? new Date(s.saleFrom) : null, saleTo: s.saleTo ? new Date(s.saleTo) : null,
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Yayın ayarları kaydedilemedi." };
  }
  const pub = await getPublication(tid, mscId, channelId);
  // Varyasyonlu ürünün rengi (0209): kart bu sitede renk grubunun ANA ürününe bağlıysa ayrı ürün AÇILMAZ; grup yayını
  // (ana ürün + tüm renk varyasyonları) güncellenir. Döngüsel içe aktarma olmasın diye dinamik.
  let variant: Awaited<ReturnType<typeof findVariantParentForMsc>> = null;
  try { variant = await findVariantParentForMsc(tid, mscId, channelId); } catch { variant = null; }
  if (variant?.wooProductId) {
    const { publishVariableGroup } = await import("../variants/publishVariable");
    const r = await publishVariableGroup(tid, variant.groupKey, channelId);
    return r.ok ? { ok: true, wooProductId: r.parentId } : { ok: false, error: r.error ?? "Varyasyonlu ürün güncellenemedi." };
  }
  // Sipariş stok + damgayı atomik değiştirir: stok mutlaka damgadan sonra okunmalı.
  msc = await getMasterStockCard(tid, mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };

  // Fiyat (kanal "KDV dahil" ise KDV'li) + stok toplamı — ortak çekirdek.
  // Ek Kargo Ücreti fiyata DAHİL edilir (dropshipping kargo maliyeti satışa yansır; SmartStore ile simetrik).
  const excel = applyExcelOffer(msc, await getExcelOfferForPublication(tid, mscId, channelId), pub?.manualStock ?? 0);
  msc = excel.msc;
  if (excel.managed && msc.stock > 0) {
    try { await requireExcelOfferSupport(c); } catch (error) { return { ok: false, error: (error as Error).message }; }
  }
  const rules = toPrRules(await listActivePricingRules(tid));
  const regularExVat = channelExVatPrice(msc, rules, channelId) + (parseFloat(msc.extraShipping ?? "") || 0);
  const regularVat = parseFloat(msc.vatRate ?? "") || 0;
  const regular = c.pricesTaxInclusive ? regularExVat * (1 + regularVat / 100) : regularExVat;
  const totalStock = channelStock(msc, excel.manualStock);

  const existingId = pub?.wooProductId ?? null;
  // İçerik sahibi: ürün ayarı (contentOwner) site ayarını ezer; varsayılan pivoxml her şeyi yazar. PivoSEO kurulu
  // sitede MEVCUT üründe yalnız izinli alanlar yazılır + ürüne _pivoseo_skip işareti gider. Kayıtlı yayın ayarı DEĞİŞMEZ.
  const contentPolicy = await contentPolicyFor(tid, channelId, msc.contentOwner);
  const pivoseoAllowed = existingId ? contentPolicy.allowed : null;
  if (pivoseoAllowed) s = { ...s, updateFields: restrictForPivoseo(s.updateFields, pivoseoAllowed) };
  // Güncellemede yalnız seçili alanlar gönderilir (null = hepsi); oluşturmada tümü.
  const fieldWanted = fieldGate(s.updateFields, !!existingId);
  const want = (field: string) => !s.transientUpdateFields && excel.managed && (field === "price" || field === "stock") || fieldWanted(field);

  // type YALNIZ oluşturmada: güncellemede "simple" göndermek devralınan VARYASYONLU ürünü basite çevirip
  // varyasyonlarını öksüz bırakıyordu (her kart kaydı / AI doldurma / içerik içe aktarmada).
  const body: Record<string, unknown> = { ...(existingId ? {} : { type: "simple" }), status: "publish", ...(excel.managed ? { backorders: "no" } : {}) };
  if (want("name")) body.name = msc.name;
  if (want("longDescription")) body.description = msc.longDescription ?? "";
  if (want("shortDescription")) body.short_description = msc.shortDescription ?? "";
  if (want("price")) {
    body.regular_price = regular.toFixed(2);
    // İndirim + tarihleri (süresi bitmiş indirim gönderilmez — Merchant sahte indirim; bkz. publishCore.saleFields).
    Object.assign(body, saleFields({ saleEnabled: !!s.saleEnabled, salePercent: s.salePercent != null ? String(s.salePercent) : null, saleFrom: s.saleFrom ? new Date(s.saleFrom) : null, saleTo: s.saleTo ? new Date(s.saleTo) : null }, regular));
  }
  // stock_status'u AÇIKÇA gönder: WC, qty=0'da durumu her zaman "outofstock"a çevirmez (backorder/ayar/
  // önceki manage_stock=false'a bağlı). Tema stok SAYISINI gizlediği için site "Stokta/Stokta yok"u
  // stock_status'tan gösterir → 0 stok sitede görünmüyordu. Artık deterministik.
  if (want("stock")) { body.manage_stock = true; body.stock_quantity = totalStock; body.stock_status = totalStock > 0 ? "instock" : "outofstock"; }
  // Kategori: seçili id varsa onu; yoksa MSC'nin kategori ADINDAN Woo'da çöz/oluştur. Böylece toplu
  // yayında (categoryId göndermeyen bulkPublishManual) ürünler "Uncategorized" kalmaz → ürün detayı,
  // kategori sayfaları ve Kategoriler mega-menüsü gerçek kategorilerle dolar.
  if (want("category")) {
    // Öncelik: seçili kategori id > ağaç/override kategori ADI (s.categoryName) > MSC'nin kendi kategorisi.
    const catName = (s.categoryName ?? "").trim() || msc.category;
    const catIds = s.categoryId ? [s.categoryId] : catName ? await ensureWooCategoryPath(c, catName) : [];
    if (catIds.length) body.categories = catIds.map((id) => ({ id }));
  }
  // Marka: yayında seçilen marka; seçilmediyse KARTIN markası (geçersiz "HP;CANON"/"Noname" hariç) — önceden kart markası
  // hiç gitmiyordu, sitede ilk yayındaki (ör. XML'in yazıcı markası) kalıyordu (Merchant yanlış beyan riski).
  // Kartın markası önceliklidir (senkronla aynı kural); kart markası boş/geçersizse yayında seçilen marka.
  if (want("brand")) {
    const cardBrandId = makerBrand(msc.brand) ? await wooBrandTermId(c, channelId, makerBrand(msc.brand)) : null;
    if (cardBrandId) body.brands = [{ id: cardBrandId }];
    else if (s.brandId) body.brands = [{ id: s.brandId }];
  }
  // Basit ürün nitelikleri (global nitelik id + seçili terim ADLARI). Yalnız seçim VARSA gönderilir —
  // boş `attributes: []` göndermek üründeki mevcut nitelikleri SİLER. Oluşturmada hep; toplu yayında
  // (updateFields=null → want true) mevcut ürünlere de uygulanır. Tekil modal nitelik toplamadığı için
  // "attributes" WOO_FIELDS'te yok → güncellemede istemeden gönderilmez (regresyon yok).
  if (s.attributes?.length && (want("attributes") || !existingId)) {
    const attrs = s.attributes.filter((a) => a.id > 0 && a.options.length);
    if (attrs.length) body.attributes = attrs.map((a, i) => ({ id: a.id, position: i, visible: a.visible !== false, variation: false, options: a.options }));
  }
  // Boyut: en=genişlik, boy=uzunluk, yükseklik=height. Değer yoksa boş → Woo o boyutu temizler.
  if (want("dimensions")) {
    const dstr = (v?: string | null) => { const n = parseFloat(v ?? "") || 0; return n > 0 ? String(n) : ""; };
    body.dimensions = { length: dstr(msc.boy), width: dstr(msc.en), height: dstr(msc.yukseklik) };
  }
  // Ağırlık: diğer alanlar gibi normal senkron edilir (kullanıcı kararı — Woo "Ağırlık" alanını
  // min. sepet miktarı olarak kullanıyor ve panelden yönetmek istiyor). Panelde ağırlık boş/0 ise
  // GÖNDERİLMEZ: sitede elle girilmiş değer silinmesin.
  if (want("weight")) {
    const w = parseFloat(msc.weight ?? "") || 0;
    if (w > 0) body.weight = String(w);
  }
  // Öne çıkan + vergi sınıfı = YAYIN AYARI: oluşturmada hep; mevcut üründe panelde DEĞİŞTİRİLDİYSE (eskiden modal
  // updateFields'i bu anahtarları içermediği için hiç gitmiyordu). Değişmediyse gönderilmez → site sahibinin sitede elle
  // yaptığı "öne çıkar" işaretini her kart kaydında ezmez.
  const featuredChanged = !s.transientUpdateFields && !!prevPublication && !!prevPublication.featured !== !!s.featured;
  const taxChanged = !s.transientUpdateFields && !!prevPublication && (prevPublication.taxClass ?? "") !== (s.taxClass ?? "");
  if (want("featured") || !existingId || featuredChanged) body.featured = !!s.featured;
  if (want("taxClass") || !existingId || taxChanged) body.tax_class = s.taxClass ?? "";
  // SKU / slug yalnız oluşturmada (SEO/eşleşme bozulmasın).
  if (!existingId) {
    if (msc.sku) body.sku = msc.sku;
    if (msc.sefUrl) body.slug = msc.sefUrl;
  }

  // Görseller: oluşturmada hep; güncellemede yalnız "images" seçiliyse. Önce MSC görselleri; boşsa kaynak feed ürünü.
  const sendImages = want("images");
  let imagesSent = false; // body.images GERÇEKTEN gönderildi mi (orphan temizliği + kayıt buna bağlı)
  let usedMediaIds = false; // görseller WP medyaya bizce yüklendi mi (media id) — URL'e düşmediysek retry gereksiz
  if (sendImages) {
    let imgs = (msc.images ?? []).slice(0, 10);
    if (imgs.length === 0 && msc.sourceFeedProductId) {
      const src = await getFeedProduct(tid, msc.sourceFeedProductId);
      imgs = (src?.images ?? []).slice(0, 10);
    }
    // WooCommerce görseli URL'den çeker → sadece mutlak/erişilebilir URL'ler gönderilir.
    const abs = imgs.map(toAbsoluteImage).filter((u): u is string => !!u);
    // GÜVENLİK: yalnız çözülmüş görsel VARKEN galeriyi değiştir. Boş liste (`images: []`) göndermek
    // WooCommerce'de galeriyi TAMAMEN SİLER; MSC görselsizken ya da URL çözülemezken her yayın/kaydetme
    // sitedeki görselleri yok ediyordu. Galeriyi kasıtlı boşaltmak ayrı ve açık bir işlem olmalı.
    if (abs.length > 0) {
      // ÖNCE görselleri BİZ indirip WP medyaya yükle (tarayıcı başlıkları → tedarikçi hotlink 403'ünü aşar) →
      // Woo'ya media id ver; Woo görseli yeniden İNDİRMEZ, "ürün yayınlanmadı" hatası biter. WP medya yüklenemezse
      // URL'e düş — Woo indirmeyi dener (o durumda aşağıdaki görselsiz-retry devreye girer).
      const mediaIds = await wooSideloadImages(c, abs);
      if (mediaIds.length > 0) { body.images = mediaIds.map((id) => ({ id })); imagesSent = true; usedMediaIds = true; }
      else { body.images = abs.map((srcUrl) => ({ src: srcUrl })); imagesSent = true; }
    }
  }

  // Woo meta_data: SEO eklentisi meta'sı + bu kanalı hedefleyen ACF özel alanları. Değer varsa her yayında gider.
  const metaData: { key: string; value: string }[] = s.transientUpdateFields
    ? (want("price") || want("stock") ? excelOfferMeta(excel.offer, totalStock) : [])
    : [{ key: "_vst_ask_price_when_out_of_stock", value: msc.askPriceWhenOutOfStock ? "yes" : "no" }, { key: "_vst_free_shipping", value: msc.freeShipping ? "yes" : "no" }, ...personalizationMetaFor(msc, pub?.pendingFields), ...bulkOrderMetaFor(msc, pub?.pendingFields), ...excelOfferMeta(excel.offer, totalStock)];
  const seoPlugin = channelSeoPlugin({ settings: (await getChannel(tid, channelId))?.settings ?? {} });
  // SEO meta yalnız kanalda eklenti seçiliyse + ilgili alan "Güncellenecek Alanlar"da işaretliyse gider
  // (oluşturmada want hepsini kapsar). Odak kelime meta başlık/açıklamadan biri seçiliyse eklenir.
  if (seoPlugin && (want("metaTitle") || want("metaDescription"))) {
    metaData.push(...wooSeoMeta(seoPlugin, {
      title: want("metaTitle") ? msc.metaTitle : null,
      description: want("metaDescription") ? msc.metaDescription : null,
      focusKeyword: msc.metaKeywords?.[0] ?? null,
    }));
  }
  if ((!pivoseoAllowed || pivoseoAllowed.includes("customValues")) && (!s.transientUpdateFields || s.updateFields?.includes("customValues"))) {
    const acfDefs = (await listCustomFields(tid)).filter((d) => d.channelIds.includes(channelId));
    metaData.push(...customFieldMeta(acfDefs, (msc.customValues ?? {}) as Record<string, string>));
  }
  // Tahmini teslimat süresi (gün) = tedarikçi ortalama teslim + ürüne özel ek gün. Tema _vt_delivery_days meta'sını okur.
  if (!s.transientUpdateFields) {
    const delSupplier = msc.supplierId ? await getSupplier(tid, msc.supplierId).catch(() => null) : null;
    const deliveryTotal = (delSupplier?.avgDeliveryDays ?? 0) + (msc.deliveryDays ?? 0);
    if (deliveryTotal > 0) metaData.push({ key: "_vt_delivery_days", value: String(deliveryTotal) });
  }
  // Adet Artış Miktarı (orderIncrement) → eklenti _vst_min_qty: sepette min N + adet N'in katlarıyla artar.
  if (!s.transientUpdateFields) {
    const orderInc = msc.orderIncrement ?? 1;
    // Mevcut üründe 1 de yazılır: adet artışı 10 → 1 indirildiyse sitedeki eski _vst_min_qty kalmasın.
    if (orderInc > 1 || excel.managed || existingId) metaData.push({ key: "_vst_min_qty", value: String(orderInc) });
  }
  if (contentPolicy.skipFlag !== null) metaData.push({ key: PIVOSEO_SKIP_META, value: contentPolicy.skipFlag });
  // Üretici markası (_vst_brand): eklenti Merchant feed'i + JSON-LD'si bunu okur → muadil ürün OEM markasıyla gitmez.
  if (!s.transientUpdateFields) metaData.push({ key: "_vst_brand", value: makerBrand(msc.brand) }, { key: "_vst_gtin", value: cardGtin(msc.barcode) });
  // Elle renk grubu (Ürün detayı > Renk varyantları): Pivomart _pm_color_* metaları. Kaydı olmayan kart yazılmaz (tema otomatik
  // eşleştirir); gruptan çıkarma/silme ayrıca lib/colorVariants/push.ts ile boş değerle yazılır.
  if (!s.transientUpdateFields) {
    const colorRow = await getMscColorRow(tid, msc.id).catch(() => null);
    if (colorRow) metaData.push(...colorMeta(colorRow));
  }
  // Videolar (Fotoğraf & Video → Pivomart "Videoyu İzle"): yalnız liste siteye son gidenden farklıysa (videos_hash) ve
  // "Görseller" ya da "Videolar" güncellenecek alanlardaysa. Dosyalar sitede arka planda iner; hazır olmayan dosya
  // meta'ya yazılmaz, yayın "videos" alanıyla senkron sırasına bırakılır (drain ≤5 dk'da tamamlar).
  const videos = normalizeMscVideos(msc.videos);
  const videoHash = videosHash(videos);
  const videoGate = !s.transientUpdateFields && (!existingId || !Array.isArray(s.updateFields) || s.updateFields.includes("images") || s.updateFields.includes("videos"));
  let videoRes: SiteVideosResult | null = null;
  if (videoGate && (existingId ? videoHash !== (pub?.videosHash ?? "") : videos.length > 0)) {
    videoRes = await resolveSiteVideos(c, videos);
    metaData.push({ key: VIDEO_META, value: videoRes.meta });
  }
  if (metaData.length) body.meta_data = metaData;

  try {
    if (msc.askPriceWhenOutOfStock || (pub?.pendingFields ?? []).includes("askPriceWhenOutOfStock")) await requireAskPriceSupport(tid, channelId, c);
    const doReq = (b: Record<string, unknown>) => existingId
      ? wooRequest(c, `/products/${existingId}`, { method: "PUT", body: JSON.stringify(b) })
      : wooRequest(c, "/products", { method: "POST", body: JSON.stringify(b) });
    let res = await doReq(body);
    // Görseli Woo'nun indirmesine BIRAKTIYSAK (media id kullanmadık) ve istek düştüyse: neredeyse kesin
    // tedarikçi görseline 403 (hotlink) → ürün en azından OLUŞSUN diye görselsiz TEK sefer yeniden dene.
    if (!res.ok && imagesSent && !usedMediaIds) {
      const firstErr = await errMsg(res);
      const noImg = { ...body }; delete noImg.images;
      const res2 = await doReq(noImg);
      if (res2.ok) {
        res = res2; imagesSent = false;
        await insertSyncLogs(tid, [{ channelId, mscId: msc.id, sku: msc.sku ?? "", action: "error", source: "publish", note: `Görseller alınamadı (${firstErr}); ürün görselsiz yayınlandı — WP medya/app-password erişimini kontrol edin` }]).catch(() => {});
      } else {
        return { ok: false, error: firstErr };
      }
    } else if (!res.ok) {
      return { ok: false, error: await errMsg(res) };
    }
    const j = (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    // YAZ-DOĞRULA: fiyat gönderildiyse Woo'nun yanıtta GERÇEKTEN kaydettiği regular_price ile kıyasla.
    // Woo 200 deyip fiyatı işlemeyebiliyor; sapma sync geçmişine düşer ki "fiyat neden değişmedi" görünmez kalmasın.
    if (want("price") && body.regular_price != null) {
      const sent = parseFloat(String(body.regular_price));
      const applied = parseFloat(String(j.regular_price ?? ""));
      if (Number.isFinite(sent) && Number.isFinite(applied) && Math.abs(applied - sent) >= 0.01) {
        await insertSyncLogs(tid, [{ channelId, mscId: msc.id, sku: msc.sku ?? String(j.id ?? ""), action: "error", source: "publish", note: `Woo fiyatı uygulamadı: gönderilen ${sent}, sitede kalan ${applied}` }]).catch(() => {});
      }
    }
    const newMediaIds = ((j.images ?? []) as { id?: number }[]).map((i) => Number(i.id)).filter(Boolean);
    // Galeri güncellendiyse: artık üründe olmayan eski medyaları WP medya kütüphanesinden de sil (orphan temizliği).
    // GERÇEKTEN yeni galeri gönderdiysek (imagesSent). Aksi halde j.images mevcut galeriyi döndürür ve
    // kayıtlı id'lerle eşleşmezse hâlâ kullanımda olan medyayı yanlışlıkla silerdik.
    if (existingId && imagesSent && pub) {
      const orphans = (pub.mediaIds ?? []).filter((id) => !newMediaIds.includes(id));
      for (const mid of orphans) { try { await wpV2Request(c, `/media/${mid}?force=true`, { method: "DELETE" }); } catch { /* atla */ } }
    }
    // Galeri gönderildiyse yeni medya id'lerini sakla; gönderilmediyse eskiyi koru.
    const storedMediaIds = imagesSent ? newMediaIds : (pub?.mediaIds ?? []);
    if (pub) await setPublicationResult(tid, pub.id, { wooProductId: Number(j.id), mediaIds: storedMediaIds, status: "published", lastPublishedAt: new Date(), ...(videoRes?.complete ? { videosHash: videoHash } : {}) });
    if (pub && videoRes?.retry) await bumpPublicationSyncAttempt(tid, pub.id, { ensurePending: true, pendingField: "videos" }).catch(() => {});
    if (videoRes?.warnings.length) await insertSyncLogs(tid, [{ channelId, mscId: msc.id, sku: msc.sku ?? String(j.id ?? ""), action: "error", source: "publish", note: videoRes.warnings.join(" · ") }]).catch(() => {});
    if (pub && want("stock")) {
      const appliedStock = j.stock_quantity == null ? NaN : Number(j.stock_quantity);
      const stockVerified = Number.isFinite(appliedStock) && (excel.managed ? appliedStock >= 0 && appliedStock <= totalStock : appliedStock === totalStock);
      // İçerik işaretlerini burada temizleme. Eski yanıt ya da doğrulanamayan stok,
      // last_synced değerini geçersiz kılıp sonraki drain turunda güncel stoğu gönderir.
      await completePublicationSync(tid, pub.id, stockVerified ? (pub.pendingAt ?? null) : null, null, stockVerified ? appliedStock : totalStock, { keepPending: true });
      if (!stockVerified) {
        await bumpPublicationSyncAttempt(tid, pub.id, { ensurePending: true });
        await insertSyncLogs(tid, [{ channelId, mscId: msc.id, sku: msc.sku ?? String(j.id ?? ""), action: "error", source: "publish", note: `Woo stok doğrulanamadı: gönderilen ${totalStock}, yanıtta ${String(j.stock_quantity ?? "yok")} — yeniden denenecek` }]).catch(() => {});
        return { ok: false, error: "Ürün kaydedildi ancak stok sitede doğrulanamadı; yeniden senkronlanacak." };
      }
    }
    if ((msc.askPriceWhenOutOfStock || (pub?.pendingFields ?? []).includes("askPriceWhenOutOfStock")) &&
      (!Array.isArray(j.meta_data) || !j.meta_data.some((m: { key: string; value: unknown }) => m.key === "_vst_ask_price_when_out_of_stock" && m.value === (msc.askPriceWhenOutOfStock ? "yes" : "no")))) {
      if (pub) await bumpPublicationSyncAttempt(tid, pub.id, { ensurePending: true, pendingField: "askPriceWhenOutOfStock" });
      return { ok: false, error: "Ürün kaydedildi ancak Fiyat Sorunuz ayarı sitede doğrulanamadı." };
    }
    if (excel.managed) {
      const metaMismatch = totalStock > 0 && excelOfferMeta(excel.offer, totalStock).some(expected =>
        !Array.isArray(j.meta_data) || !j.meta_data.some((actual: { key: string; value: unknown }) => actual.key === expected.key && String(actual.value) === String(expected.value)));
      const applied = Number(j.regular_price);
      if (metaMismatch || j.regular_price == null || !Number.isFinite(applied) || Math.abs(applied - regular) >= 0.01) {
        if (pub) await bumpPublicationSyncAttempt(tid, pub.id, { ensurePending: true });
        return { ok: false, error: "Excel teklifinin fiyatı veya koruma bilgileri sitede doğrulanamadı; yeniden senkronlanacak." };
      }
    }
    await noteProductsChanged(tid, channelId, [Number(j.id)]); // XML feed aynası (yeni/güncellenen ürün)
    return { ok: true, wooProductId: Number(j.id) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
