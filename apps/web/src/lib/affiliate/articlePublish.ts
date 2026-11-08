// Affiliate blog yazısını (tüm yazı türleri; ayarlar options.*, en altta isteğe bağlı AI video) bir affiliate sitesinde WordPress YAZISI olarak yayınlar / günceller / kaldırır (wp/v2/posts).
// Ürün kutuları ve teknik karşılaştırma PivoAffiliate kısa kodlarıyla ([pa_product id] / [pa_compare ids]; id = sitedeki Woo ürünü)
// → tıklama sayacı, platform düğmeleri ve güvenli mod temada. Sitede yayında olmayan ürün isteğe bağlı önce yayınlanır
// (publishAffiliateProduct; teklif ürünü yeni sayfa açmaz). Kaldırma = yazı sitede ÇÖPE (geri alınabilir).
// Worker'dan da çağrılabilsin diye göreli import.
import {
  getAffiliateArticle, getChannel, getChannelCredentials, getAffiliateArticlePublication, saveAffiliateArticlePublication,
  affiliateWooIdsFor, getAffiliateProductBriefs, getAffiliateProduct, listRelatedArticleLinks, patchAffiliateArticleOptions,
} from "@velocity/db";
import { normalizeArticleSettings } from "./articleSettings";
import { articleVideoForSite } from "./articleVideo";
import { wpV2Request, wooSideloadImages } from "../woo/client";
import { channelSeoPlugin } from "../channels/seoPlugin";
import { wooSeoMeta } from "../msc/seoMeta";
import { publishAffiliateProduct, appBase } from "./publish";
import { disclosureFor } from "./content";
import { normalizeArticleContent, renderArticleHtml, isArticleKind, type ArticleContent } from "./articles";
import { affiliateKindOf } from "./platformKind";
import { pingIndexNow } from "./indexnow";

export interface ArticlePublishResult { ok: boolean; wpPostId?: number; link?: string; created?: boolean; error?: string; warning?: string }
export interface ArticlePublishOptions { status: "draft" | "publish"; publishMissing: boolean; disclosure: boolean }

async function errMsg(res: Response): Promise<string> {
  try { const j = (await res.json()) as { message?: string }; if (j?.message) return String(j.message); } catch { /* json değil */ }
  return `HTTP ${res.status}`;
}

/** Panelde üretilen adım görsellerini sitenin medyasına taşır (site başına bir kez; eşleme options.siteImages). Taşınamazsa panel adresi kullanılır. */
async function siteStepImages(tenantId: string, articleId: string, channelId: string, cred: NonNullable<Awaited<ReturnType<typeof getChannelCredentials>>>, options: unknown, content: ArticleContent, notes: string[]): Promise<ArticleContent> {
  if (!content.steps.some((s) => s.image?.url.startsWith("/uploads/"))) return content;
  const base = appBase();
  const all = ((options as { siteImages?: Record<string, Record<string, string>> })?.siteImages ?? {});
  const map = { ...(all[channelId] ?? {}) };
  let changed = false, fallback = false;
  const steps: ArticleContent["steps"] = [];
  for (const st of content.steps) {
    const local = st.image?.url;
    if (!st.image || !local?.startsWith("/uploads/")) { steps.push(st); continue; }
    let url = map[local];
    if (!url && base) {
      const [id] = await wooSideloadImages(cred, [base + local]).catch(() => [] as number[]);
      const res = id ? await wpV2Request(cred, `/media/${id}`).catch(() => null) : null;
      const src = res?.ok ? ((await res.json()) as { source_url?: string }).source_url : undefined;
      if (src && /^https?:\/\//.test(src)) { url = src; map[local] = src; changed = true; }
      else { url = base + local; fallback = true; }
    }
    steps.push(url ? { ...st, image: { ...st.image, url } } : { ...st, image: null });
  }
  if (changed) await patchAffiliateArticleOptions(tenantId, articleId, { siteImages: { ...all, [channelId]: map } }).catch(() => false);
  if (fallback) notes.push("Bazı adım görselleri sitenin medyasına alınamadı; panel adresinden gösteriliyor.");
  return { ...content, steps };
}

export async function publishAffiliateArticle(tenantId: string, articleId: string, channelId: string, opts: ArticlePublishOptions): Promise<ArticlePublishResult> {
  const [article, channel, cred] = await Promise.all([getAffiliateArticle(tenantId, articleId), getChannel(tenantId, channelId), getChannelCredentials(tenantId, channelId)]);
  if (!article || !isArticleKind(article.kind)) return { ok: false, error: "İçerik bulunamadı." };
  if (!channel || channel.type !== "woocommerce" || !cred) return { ok: false, error: "Site bulunamadı ya da WordPress/WooCommerce sitesi değil." };
  if (channel.purpose !== "affiliate") return { ok: false, error: "Bu site bir e-ticaret sitesi; affiliate içerik yalnız affiliate türündeki sitelere yayınlanır." };
  const fail = async (error: string): Promise<ArticlePublishResult> => {
    const cur = await getAffiliateArticlePublication(tenantId, articleId, channelId).catch(() => null);
    // Sitede zaten olan yazı geçici hatada durumunu korur; yalnız son hata yazılır.
    const keep = cur?.wpPostId && (cur.status === "published" || cur.status === "draft") ? (cur.status as "published" | "draft") : "error";
    await saveAffiliateArticlePublication(tenantId, { articleId, channelId, status: keep, error }).catch(() => {});
    return { ok: false, error };
  };
  const content = normalizeArticleContent(article.data, article.kind, article.productIds, article.lang);
  if (!content.title) return fail("İçerik boş; önce üretin ya da düzenleyin.");
  const notes: string[] = [];

  // 1) Ürünler sitede yayında mı? (kısa kodlar Woo ürün id'si ister)
  let wooIds = await affiliateWooIdsFor(tenantId, channelId, article.productIds);
  const missing = article.productIds.filter((id) => !wooIds[id]);
  if (missing.length && opts.publishMissing) {
    for (const pid of missing) {
      const r = await publishAffiliateProduct(tenantId, pid, channelId).catch((e) => ({ ok: false, error: (e as Error).message }));
      if (!r.ok) notes.push(`Bir ürün siteye gönderilemedi: ${r.error ?? "bilinmeyen hata"}`);
    }
    wooIds = await affiliateWooIdsFor(tenantId, channelId, article.productIds);
  }
  const briefs = await getAffiliateProductBriefs(tenantId, article.productIds);
  const names = Object.fromEntries(briefs.map((b) => [b.id, b.title]));
  const stillMissing = article.productIds.filter((id) => !wooIds[id]);
  if (stillMissing.length) notes.push(`${stillMissing.length} ürün bu sitede yayında değil; yazıda ürün kutusu olmadan yer alır.`);

  // 2) Ortaklık bildirimi (Amazon ürünü varsa Associates cümlesi; Etsy/eBay varsa genel cümle).
  let disclosure = "";
  if (opts.disclosure) {
    const kinds = new Set(briefs.map((b) => affiliateKindOf(b.marketplace)));
    disclosure = [kinds.has("amazon") ? disclosureFor(article.lang, "amazon") : "", (kinds.has("etsy") || kinds.has("ebay")) ? disclosureFor(article.lang, "etsy") : ""].filter(Boolean).join(" ");
  }
  // 3) Ayarlar: teknik özellik tablosu (tek ürünlü: toplanan veri), iç bağlantılar, en altta video (hazırsa).
  const settings = normalizeArticleSettings(article.options, article.kind);
  const specs: Record<string, { name: string; value: string }[]> = {};
  const firstId = content.items[0]?.productId ?? article.productIds[0];
  if (settings.include.specsTable && firstId) {
    const d = await getAffiliateProduct(tenantId, firstId).catch(() => null);
    if (d?.product.specs?.length) specs[firstId] = d.product.specs;
  }
  const related = settings.internalLinks ? await listRelatedArticleLinks(tenantId, channelId, articleId, article.productIds).catch(() => []) : [];
  const vid = await articleVideoForSite(tenantId, cred, article.options).catch(() => ({ video: null, warnings: [] as string[] }));
  notes.push(...vid.warnings);
  const forSite = await siteStepImages(tenantId, articleId, channelId, cred, article.options, content, notes);
  const html = renderArticleHtml(forSite, article.kind, { wooIds, names, disclosure, settings, specs, related, video: vid.video });

  // 4) WordPress yazısı (varsa güncelle; sitede silinmişse yeniden oluştur).
  const body: Record<string, unknown> = {
    title: content.title, content: html, status: opts.status, excerpt: content.metaDescription || content.verdict.slice(0, 300),
  };
  if (content.slug) body.slug = content.slug;
  const plugin = channelSeoPlugin({ settings: channel.settings });
  if (plugin) {
    const pairs = wooSeoMeta(plugin, { title: content.seoTitle, description: content.metaDescription });
    if (pairs.length) body.meta = Object.fromEntries(pairs.map((x) => [x.key, x.value]));
  }
  const pub = await getAffiliateArticlePublication(tenantId, articleId, channelId);
  try {
    let res: Response | null = null;
    let created = false;
    if (pub?.wpPostId && pub.status !== "removed") {
      res = await wpV2Request(cred, `/posts/${pub.wpPostId}`, { method: "POST", body: JSON.stringify(body) });
      if (res.status === 404 || res.status === 410) res = null; // sitede kalıcı silinmiş → yeniden oluştur
    }
    if (!res) {
      // Öne çıkan görsel: ilk ürünün görseli (yalnız yeni yazıda; her gönderimde medyaya kopya inmesin).
      const heroUrl = content.hero?.url.startsWith("/") ? (appBase() ? appBase() + content.hero.url : null) : content.hero?.url;
      const firstImg = settings.featuredImage ? heroUrl ?? briefs.find((b) => b.id === article.productIds[0])?.image : null;
      if (firstImg) {
        const media = await wooSideloadImages(cred, [firstImg]).catch(() => [] as number[]);
        if (media[0]) body.featured_media = media[0];
      }
      res = await wpV2Request(cred, "/posts", { method: "POST", body: JSON.stringify(body) });
      created = true;
    }
    if (!res.ok) return fail(`Site yanıtı: ${await errMsg(res)}`);
    const j = (await res.json()) as { id?: number; link?: string; status?: string };
    const wpPostId = Number(j.id);
    if (!wpPostId) return fail("Site yazı kimliği döndürmedi.");
    const link = typeof j.link === "string" ? j.link : null;
    const status = j.status === "publish" ? "published" : "draft";
    await saveAffiliateArticlePublication(tenantId, { articleId, channelId, status, wpPostId, link, error: notes.join(" ") || null });
    // Son gönderimin bildirim tercihi hatırlanır (video bitince otomatik yeniden gönderim aynı tercihle yapılır).
    if (settings.disclosure !== opts.disclosure) await patchAffiliateArticleOptions(tenantId, articleId, { disclosure: opts.disclosure }).catch(() => false);
    if (status === "published" && link) void pingIndexNow(cred.storeUrl, channel.settings?.indexnow?.key, [link]);
    return { ok: true, wpPostId, link: link ?? undefined, created, ...(notes.length ? { warning: notes.join(" ") } : {}) };
  } catch (e) {
    return fail(`Siteye ulaşılamadı: ${(e as Error).message}`);
  }
}

/** Yazıyı sitede çöpe atar (geri alınabilir). Sitede zaten yoksa kayıt "removed" olur. */
export async function unpublishAffiliateArticle(tenantId: string, articleId: string, channelId: string): Promise<ArticlePublishResult> {
  const pub = await getAffiliateArticlePublication(tenantId, articleId, channelId);
  if (!pub?.wpPostId) {
    if (pub) await saveAffiliateArticlePublication(tenantId, { articleId, channelId, status: "removed", error: null });
    return { ok: true };
  }
  const cred = await getChannelCredentials(tenantId, channelId);
  if (!cred) return { ok: false, error: "Site bağlantısı bulunamadı." };
  try {
    const res = await wpV2Request(cred, `/posts/${pub.wpPostId}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      const error = `Site yanıtı: ${await errMsg(res)}`;
      await saveAffiliateArticlePublication(tenantId, { articleId, channelId, status: pub.status as "published", error });
      return { ok: false, error };
    }
    await saveAffiliateArticlePublication(tenantId, { articleId, channelId, status: "removed", error: null });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `Siteye ulaşılamadı: ${(e as Error).message}` };
  }
}
