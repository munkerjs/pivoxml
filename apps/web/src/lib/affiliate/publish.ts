// Affiliate ürünü bir WooCommerce sitesine harici ürün olarak yayınlar / günceller / kaldırır.
// Yaz-doğrula: mevcut kayıt sitede yoksa (woocommerce_rest_product_invalid_id) yeniden oluşturulur; SKU çakışmasında
// sitedeki ürün bulunup güncellenir. Mevcut üründe PivoSEO kapısı (contentPolicyFor) uygulanır.
// Çok platform (0192): ana ürünün ortaklık bağlantısı platformuna göre (Amazon tag / Etsy Awin / eBay EPN; links.ts) kurulur;
// teklifleri (`listAffiliateOffers`) `_pa_offers` olarak gider — her teklifin kendi imzalı tıklama adresiyle. Teklif ürünü KENDİ
// başına yeni yayına alınmaz (ana ürünün sayfasında düğmedir); zaten ayrı yayındaysa o sayfa güncellenmeye devam eder (silme
// kullanıcı kararı).
// Worker'dan da çağrılabilsin diye göreli import.
import {
  getAffiliateProduct, getAffiliateSettings, getAffiliatePublication, saveAffiliatePublication, affiliateCategoryChain,
  getChannel, getChannelCredentials, getAffiliateContent, getAffiliateApiConfig, listAffiliateOffers,
} from "@velocity/db";
import { productLang, normalizePageContent, pageContentUsable } from "./content";
import { wooRequest, wooSideloadImages } from "../woo/client";
import { ensureWooCategoryTree } from "../storefront/wooTerms";
import { contentPolicyFor } from "../channels/pivoseo";
import { amazonCountryCode } from "./amazon";
import { affiliateKindOf, affiliateLinkFor, affiliateSkuFor, buildOffersMeta, offerMetaFor, type OfferMeta } from "./links";
import { buildAffiliateWooPayload, imagesHash } from "./publishPayload";
import { resolveAffiliateOwnVideos } from "./videoPush";
import { signClickToken, clickSecret } from "./clickToken";
import { pingIndexNow } from "./indexnow";

/** Uygulamanın herkese açık https adresi (tıklama sayacı için); yoksa sayaç yazılmaz. */
export function appBase(): string | null {
  const b = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || process.env.BASE_URL || "").trim().replace(/\/+$/, "");
  return /^https:\/\//i.test(b) ? b : null;
}

export interface PublishResult { ok: boolean; wooProductId?: number; created?: boolean; permalink?: string; error?: string; warning?: string }

type Cred = NonNullable<Awaited<ReturnType<typeof getChannelCredentials>>>;
interface WooErr { code?: string; message?: string; data?: { resource_id?: number; status?: number } }

const isInvalidId = (j: WooErr) => j.code === "woocommerce_rest_product_invalid_id";

async function wooJson(cred: Cred, path: string, init: RequestInit): Promise<{ ok: boolean; status: number; json: Record<string, unknown> & WooErr }> {
  const res = await wooRequest(cred, path, init);
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & WooErr;
  return { ok: res.ok, status: res.status, json };
}

export async function publishAffiliateProduct(tenantId: string, productId: string, channelId: string): Promise<PublishResult> {
  // Hata yazımı: sitede zaten yayında olan ürün (woo id'li) geçici hatada "published" KALIR, yalnız son hata yazılır —
  // aksi halde gece tazelemesi onu kalıcı olarak atlıyordu (yalnız "published"ları tazeler).
  const fail = async (error: string): Promise<PublishResult> => {
    const cur = await getAffiliatePublication(tenantId, productId, channelId).catch(() => null);
    const keep = cur?.status === "published" && !!cur.wooProductId;
    await saveAffiliatePublication(tenantId, { productId, channelId, status: keep ? "published" : "error", error }).catch(() => {});
    return { ok: false, error };
  };
  const [detail, channel, settings, cred, api] = await Promise.all([
    getAffiliateProduct(tenantId, productId), getChannel(tenantId, channelId), getAffiliateSettings(tenantId), getChannelCredentials(tenantId, channelId),
    getAffiliateApiConfig(tenantId),
  ]);
  if (!detail) return { ok: false, error: "Ürün bulunamadı." };
  if (!channel || channel.type !== "woocommerce" || !cred) return { ok: false, error: "Site bulunamadı ya da WooCommerce sitesi değil." };
  if (channel.purpose !== "affiliate") return { ok: false, error: "Bu site bir e-ticaret sitesi; affiliate ürün yalnız affiliate türündeki sitelere yayınlanır." };
  const p = detail.product;
  if (!p.title) return fail("Ürün bilgisi henüz toplanmadı; önce ürünü yeniden toplayın ya da sayfa HTML'ini yükleyin.");
  const pub = await getAffiliatePublication(tenantId, productId, channelId);
  // Teklif ürünü yeni sayfa açmaz: ana ürünün sayfasında platform düğmesidir. Zaten ayrı yayınlanmışsa güncellenmeye devam eder.
  if (p.primaryId && !(pub?.wooProductId && pub.status !== "removed")) {
    return { ok: false, error: "Bu ürün başka bir ürünün teklifi; sitede ana ürünün inceleme sayfasında platform düğmesi olarak görünür. Ana ürünü yayınlayın." };
  }
  const kind = affiliateKindOf(p.marketplace);
  // Amazon takip kimliği önceliği: bu site × pazaryeri → pazaryeri (platform) → genel kimlik.
  const amazonTagFor = (marketplace: string, platformTag: string | null | undefined) =>
    channel.settings?.affiliate?.tags?.[marketplace] || platformTag || settings.amazonTag;
  const tag = kind === "amazon" ? amazonTagFor(p.marketplace, detail.platform?.trackingTag) : "";
  if (kind === "amazon" && !tag) return fail("Amazon Ortaklık kimliği kayıtlı değil (Platformlar).");
  const linkCfg = (amazonTag: string | null | undefined) => ({
    amazonTag, awinPublisherId: api.etsy.awinPublisherId, awinEtsyMid: api.etsy.awinEtsyMid, ebayCampaignId: api.ebay.campaignId,
  });
  const link = affiliateLinkFor(p, linkCfg(tag));
  const notes: string[] = link.warning ? [link.warning] : [];
  const policy = await contentPolicyFor(tenantId, channelId, null).catch(() => ({ allowed: null, skipFlag: null as "1" | "" | null }));

  // Kategori yolu sitede (yoksa) oluşturulur → yaprak kategori.
  let wooCategoryId: number | null = null;
  const chain = await affiliateCategoryChain(tenantId, p.categoryId);
  if (chain.length) {
    const map = await ensureWooCategoryTree(cred, { nodes: chain.map((c, i) => ({ key: c.id, name: c.name, ...(i ? { parentKey: chain[i - 1].id } : {}) })), assign: {} });
    wooCategoryId = map.get(chain[chain.length - 1].id)?.id ?? null;
  }
  const brandName = detail.brandName ?? p.rawBrand ?? null;
  // Sitenin dilindeki AI sayfa içeriği (site dili: Site ayarı affiliate.lang; yoksa ürünün pazaryeri dili).
  const lang = channel.settings?.affiliate?.lang || productLang(p);
  const contentRow = await getAffiliateContent(tenantId, productId, lang, "page");
  const content = contentRow ? normalizePageContent(contentRow.data) : null;
  const seoPlugin = channel.settings?.seo?.plugin ?? "pivomart";
  const secret = clickSecret();
  const base = appBase();
  const clickFor = (offerId: string) => (secret && base ? `${base}/api/affiliate/click?t=${signClickToken({ tenantId, productId, channelId, offerId }, secret)}` : null);
  const clickUrl = clickFor(productId);
  // "Nereden alınır": ana teklif + başka platformdaki karşılıkları (teklif ürününün kendi teklifi olmaz → yalnız ana üründe).
  const offerList: OfferMeta[] = [];
  if (!p.primaryId) {
    for (const o of await listAffiliateOffers(tenantId, productId)) {
      const ok = affiliateKindOf(o.product.marketplace);
      const oTag = ok === "amazon" ? amazonTagFor(o.product.marketplace, o.platform?.trackingTag) : "";
      if (ok === "amazon" && !oTag) { notes.push(`${o.product.marketplace} teklifi Amazon Ortaklık kimliği olmadığı için eklenmedi.`); continue; }
      const ol = affiliateLinkFor(o.product, linkCfg(oTag));
      if (ol.warning && !notes.includes(ol.warning)) notes.push(ol.warning);
      offerList.push(offerMetaFor(o.product, ol, clickFor(o.product.id)));
    }
  }
  const offers = buildOffersMeta(offerMetaFor(p, link, clickUrl), offerList);
  // PivoXML videoları (0194, AI ile üretilen): sitenin medyasına indirilir; hazır olana kadar uygulamanın adresinden oynar.
  const ownVideos = p.ownVideos?.length ? await resolveAffiliateOwnVideos(cred, p.ownVideos, base) : null;
  for (const w of ownVideos?.warnings ?? []) if (!notes.includes(w)) notes.push(w);
  const hash = imagesHash(p.images);
  const build = (isUpdate: boolean, forcePublish = false) => buildAffiliateWooPayload({
    product: p,
    affiliateUrl: link.url,
    country: kind === "amazon" ? amazonCountryCode(p.marketplace) : "",
    sku: affiliateSkuFor(p),
    offers,
    brandName, wooCategoryId, allowed: policy.allowed, isUpdate,
    sendImages: !isUpdate || pub?.imagesHash !== hash,
    pivoseoSkip: policy.skipFlag,
    content: content && pageContentUsable(content) ? content : null,
    seoPlugin,
    clickUrl,
    forcePublish,
    ownVideos: ownVideos?.videos,
  });

  // WooCommerce tek bir görseli indiremezse ürünün TAMAMINI reddeder (woocommerce_product_image_upload_error).
  // Yedek: görselleri biz indirip medyaya yükleriz (tarayıcı UA; uygulama şifreli bağlantıda) → id ile gönder;
  // o da olmazsa ürün görselsiz oluşturulur ve uyarı yazılır.
  let imageWarning: string | null = null;
  const send = async (path: string, method: "POST" | "PUT", isUpdate: boolean, forcePublish = false) => {
    const body = build(isUpdate, forcePublish);
    let r = await wooJson(cred, path, { method, body: JSON.stringify(body) });
    if (!r.ok && r.json.code === "woocommerce_product_image_upload_error" && Array.isArray(body.images)) {
      const ids = await wooSideloadImages(cred, (body.images as { src: string }[]).map((x) => x.src)).catch(() => [] as number[]);
      const retry = { ...body } as Record<string, unknown>;
      if (ids.length) retry.images = ids.map((id) => ({ id }));
      else { delete retry.images; imageWarning = "Görseller siteye yüklenemedi; ürün görselsiz gönderildi (sonra yeniden deneyin)."; }
      r = await wooJson(cred, path, { method, body: JSON.stringify(retry) });
    }
    return r;
  };

  const create = async (): Promise<PublishResult> => {
    let r = await send("/products", "POST", false);
    // Aynı SKU sitede varsa (kayıt kaybı / elle eklenmiş): o ürünü güncelle.
    if (!r.ok && r.json.code === "product_invalid_sku" && r.json.data?.resource_id) {
      r = await send(`/products/${r.json.data.resource_id}`, "PUT", true, true); // bilerek yeniden yayın: çöpteyse de geri gelir
    }
    return done(r, true);
  };
  const done = async (r: Awaited<ReturnType<typeof wooJson>>, created: boolean): Promise<PublishResult> => {
    const id = Number(r.json.id);
    if (!r.ok || !id) return fail(`Site yanıtı: ${r.json.message || `HTTP ${r.status}`}`);
    if (r.json.type && r.json.type !== "external") return fail(`Sitedeki ürün harici ürün tipine çevrilemedi (tip: ${String(r.json.type)}).`);
    // Site sahibi ürünü sitede çöpe attıysa gece güncellemesi onu GERİ GETİRMEZ: yayın "kaldırıldı" olur (Yeniden yayınla ile döner).
    if (!created && r.json.status === "trash") {
      await saveAffiliatePublication(tenantId, { productId, channelId, status: "removed", wooProductId: id, error: "Ürün sitede çöpe taşınmış; güncellenmedi." });
      return { ok: false, wooProductId: id, error: "Ürün sitede çöpe taşınmış; yeniden yayınlamak için “Yeniden yayınla”yı kullanın." };
    }
    // Görseller gitmediyse özet kaydedilmez → bir sonraki gönderimde yeniden denenir.
    await saveAffiliatePublication(tenantId, { productId, channelId, status: "published", wooProductId: id, error: [imageWarning, ...notes].filter(Boolean).join(" ") || null, imagesHash: imageWarning ? null : hash });
    const permalink = typeof r.json.permalink === "string" ? r.json.permalink : undefined;
    // Yeni sayfa: arama motorlarına hemen bildir (anahtar Site > İzinler'de tanımlıysa).
    if (created && permalink) void pingIndexNow(cred.storeUrl, channel.settings?.indexnow?.key, [permalink]);
    return { ok: true, wooProductId: id, created, permalink, ...(notes.length ? { warning: notes.join(" ") } : {}) };
  };

  try {
    if (pub?.wooProductId && pub.status !== "removed") {
      const r = await send(`/products/${pub.wooProductId}`, "PUT", true);
      if (!r.ok && isInvalidId(r.json)) return create(); // sitede silinmiş → yeniden oluştur
      return done(r, false);
    }
    return create();
  } catch (e) {
    return fail(`Siteye ulaşılamadı: ${(e as Error).message}`);
  }
}

/** Siteden kaldırır: ürün sitede ÇÖPE gider (geri alınabilir). Sitede zaten yoksa kayıt "removed" olur. */
export async function unpublishAffiliateProduct(tenantId: string, productId: string, channelId: string): Promise<PublishResult> {
  const pub = await getAffiliatePublication(tenantId, productId, channelId);
  if (!pub?.wooProductId) {
    if (pub) await saveAffiliatePublication(tenantId, { productId, channelId, status: "removed", error: null });
    return { ok: true };
  }
  const cred = await getChannelCredentials(tenantId, channelId);
  if (!cred) return { ok: false, error: "Site bağlantısı bulunamadı." };
  try {
    const r = await wooJson(cred, `/products/${pub.wooProductId}`, { method: "DELETE" });
    if (!r.ok && !isInvalidId(r.json)) {
      const error = `Site yanıtı: ${r.json.message || `HTTP ${r.status}`}`;
      await saveAffiliatePublication(tenantId, { productId, channelId, status: pub.status as "published", error });
      return { ok: false, error };
    }
    await saveAffiliatePublication(tenantId, { productId, channelId, status: "removed", error: null });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `Siteye ulaşılamadı: ${(e as Error).message}` };
  }
}
