// Blog Otopilotu — yazı gününde site başına BİR yazı (worker-güvenli: göreli import).
// Ürün = Google'da gerçek araması olan ama ilk 10'da olmayan yayındaki ürün (pickBlogAutopilotProduct). Konu/odak/sorular
// ürünün GERÇEK aramalarından (buildBlogBrief), yazı ürün sayfasına bağlanır. Mevcut blog motoru (generateOnePost) + WP yazısı.
// Uydurma istatistik/otorite YOK (GEO citeStats/authorAuthority kapalı — Merchant yanlış beyan kuralı).
import {
  getBlogAutopilot, claimBlogAutopilot, finishBlogAutopilot, pickBlogAutopilotProduct, logBlogAutopilotPost,
  getActiveAiConfigForTenant, getChannelCredentials, getChannel, listGeneratedTitles, logGeneratedPost, normalizeBlogTitle,
  tenantHasModule, createNotification,
} from "@velocity/db";
import { wpV2Request } from "../woo/client";
import { channelSeoPlugin } from "../channels/seoPlugin";
import { wooSeoMeta } from "../msc/seoMeta";
import { generateOnePost } from "../blog/generate";
import { DEFAULT_SETTINGS, DEFAULT_GEO, type ContentSettings, type LengthKey } from "../blog/pure";
import { buildBlogBrief } from "../searchConsole/blogBrief";
import { istanbulDay } from "../seoAutopilot/core";
import { applyProductCard, imageHeadings, insertFigureAfterHeading } from "../blog/productCard";
import { attachMediaToPost, makeBlogImages, wooProductImage } from "../blog/autoImages";

export interface BlogAutopilotRunResult { ok: boolean; note?: string; error?: string; wpPostId?: number; title?: string }

export async function runBlogAutopilot(tenantId: string, channelId: string, now = new Date()): Promise<BlogAutopilotRunResult> {
  const day = istanbulDay(now);
  const rec = await getBlogAutopilot(tenantId, channelId);
  if (!rec) return { ok: false, error: "Blog Otopilotu ayarı yok." };
  if (rec.lastRunDay === day) return { ok: true, note: "Bugünün yazısı zaten yazıldı." };
  if (!(await claimBlogAutopilot(tenantId, channelId))) return { ok: false, error: "Şu anda bir yazı üretiliyor." };
  // Hata günü KAPATMAZ (sonraki turda yeniden dener) — yalnız "yazılacak ürün kalmadı" ve başarı günü kapatır.
  const fail = async (error: string, closeDay = false) => { await finishBlogAutopilot(tenantId, channelId, { day: closeDay ? day : null, error }); return { ok: false, error }; };
  try {
    if (!(await tenantHasModule(tenantId, "blog"))) return await fail("Paketinizde Blog modülü yok.", true);
    const cfg = await getActiveAiConfigForTenant(tenantId);
    if (!cfg) return await fail("AI yapılandırması yok (Araçlar → Entegrasyonlar).", true);
    const cred = await getChannelCredentials(tenantId, channelId);
    if (!cred) return await fail("Site bulunamadı.", true);
    const ch = await getChannel(tenantId, channelId);
    const cand = await pickBlogAutopilotProduct(tenantId, channelId);
    if (!cand) return await fail("Yazılacak ürün kalmadı (Search Console verisi olan, stokta ve daha önce yazılmamış ürün yok).", true);

    const brief = buildBlogBrief({
      name: cand.name, path: cand.path, storeUrl: cred.storeUrl, siteName: ch?.name,
      queries: cand.topQueries.map((q) => ({ query: q.q, impressions: q.i, position: q.p })),
    });
    const productUrl = cand.url || brief.productUrl;

    // Tekrar başlık olmasın: sitedeki yazılar + üretim kaydı.
    const avoid = new Set<string>();
    try {
      for (let page = 1; page <= 5; page++) {
        const res = await wpV2Request(cred, `/posts?per_page=100&page=${page}&status=publish,draft,pending,private,future&_fields=title`);
        if (!res.ok) break;
        const arr = (await res.json()) as { title?: { rendered?: string } }[];
        arr.forEach((p) => { const t = String(p?.title?.rendered ?? "").trim(); if (t) avoid.add(t); });
        if (arr.length < 100) break;
      }
    } catch { /* WP okunamadı — üretim kaydıyla sürer */ }
    try { (await listGeneratedTitles(tenantId, channelId)).forEach((g) => g.title && avoid.add(g.title)); } catch { /* yok */ }

    const settings: ContentSettings = {
      ...DEFAULT_SETTINGS, contentType: "product", lengthKey: rec.lengthKey as LengthKey,
      enrich: { ...DEFAULT_SETTINGS.enrich, faq: brief.questions.length > 0, conclusion: true },
      geo: { ...DEFAULT_GEO, targetQuestions: brief.questions.join("\n"), citeStats: false, authorAuthority: false },
    };
    const plugin = ch ? channelSeoPlugin({ settings: ch.settings }) : null;
    const post = await generateOnePost(cfg, { topic: brief.topic, productName: cand.name, productUrl, settings, avoidTitles: [...avoid], withSeo: !!plugin });
    const avoidNorm = new Set([...avoid].map(normalizeBlogTitle));
    if (avoidNorm.has(normalizeBlogTitle(post.title))) return await fail(`Üretilen başlık sitede zaten var ("${post.title}"); sonraki turda yeniden denenecek.`);

    // Görseller + ürün kartı: hiçbiri yazıyı DURDURMAZ (görsel olmazsa yazı yine gider, not düşülür).
    let content = post.content;
    const product = await wooProductImage(cred, cand.wooId);
    const headings = imageHeadings(content, 2);
    const imgs = await makeBlogImages({ tenantId, cfg, cred, title: post.title, productName: cand.name, product, headings })
      .catch((e) => ({ featured: null, inline: [], notes: [`Görseller: ${(e as Error).message}`] }));
    for (const it of imgs.inline) content = insertFigureAfterHeading(content, it.heading, { url: it.image.url, alt: it.image.alt });
    content = applyProductCard(content, { name: cand.name, url: productUrl, image: product?.src ?? null });

    const body: Record<string, unknown> = { title: post.title, content, excerpt: post.excerpt, status: rec.targetStatus, categories: rec.categoryIds };
    if (imgs.featured) body.featured_media = imgs.featured.mediaId;
    const focus = brief.focusKeyword || post.seo.focusKeyword;
    if (plugin) {
      const pairs = wooSeoMeta(plugin, { title: post.seo.seoTitle, description: post.seo.seoDescription, focusKeyword: focus });
      if (pairs.length) body.meta = Object.fromEntries(pairs.map((x) => [x.key, x.value]));
    }
    const res = await wpV2Request(cred, "/posts", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { const j = (await res.json()) as { message?: string }; if (j?.message) msg = j.message; } catch { /* json değil */ }
      return await fail(`Yazı siteye gönderilemedi: ${msg}`);
    }
    const wpPostId = Number(((await res.json()) as { id?: number }).id) || null;
    // Yüklenen görselleri yazıya bağla (ürünün kendi görseli HARİÇ — o ürüne ait kalmalı).
    if (wpPostId) {
      const own = [...(imgs.featured && imgs.featured.source !== "product" ? [imgs.featured.mediaId] : []), ...imgs.inline.map((x) => x.image.mediaId)];
      await attachMediaToPost(cred, wpPostId, own).catch(() => {});
    }
    await logGeneratedPost(tenantId, channelId, { title: post.title, topic: brief.topic, wpPostId }).catch(() => {});
    await logBlogAutopilotPost(tenantId, channelId, { mscId: cand.mscId, wooId: cand.wooId, wpPostId, title: post.title, focusKeyword: focus || null, status: rec.targetStatus });
    const note = `${rec.targetStatus === "publish" ? "Yayınlandı" : "Taslak olarak eklendi"}: "${post.title}" (${cand.name})${imgs.notes.length ? ` — ${imgs.notes.slice(0, 2).join(" ")}` : ""}`;
    await finishBlogAutopilot(tenantId, channelId, { day, note });
    await createNotification(tenantId, { title: "Blog Otopilotu yeni yazı ekledi", body: note, level: "info", link: "/seo/health" }).catch(() => {});
    return { ok: true, note, wpPostId: wpPostId ?? undefined, title: post.title };
  } catch (e) {
    return await fail((e as Error).message || "Yazı üretilemedi.");
  }
}
