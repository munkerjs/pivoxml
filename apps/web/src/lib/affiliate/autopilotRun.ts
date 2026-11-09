// Affiliate Otopilot akışı (worker): plan → keşif → uygunluk elemesi → aktarım → doğrulama + niş kategori → AI içerik → sitede yayın → blog.
// Her ürün affiliate_autopilot_items'ta kendi aşamasını taşır; iş kesilirse sonraki çalışma kaldığı yerden sürer. Amazon bot korumasını
// aşma girişimi YOK: engel gelirse aşama kesilir. İçerik güvenli modu generateContent/generateArticle içinde. Göreli import (worker).
import { getImageProviderKeysForTenant,
  getAutopilot, updateAutopilot, startAutopilotRun, bumpAutopilotRun, logAutopilotEvent, finishAutopilotRun, autopilotMonthUsage, upsertAutopilotCandidates,
  listAutopilotItems, updateAutopilotItem, countAutopilotItems, countAutopilotPublishedSince, listAutopilotBlogItems, markAutopilotItemsInArticle,
  getChannel, getActiveAiConfigForTenant, getAffiliateSettings, getAffiliateScraperConfig, listAffiliatePlatforms, getAffiliateProduct, getAffiliateContent, updateAffiliateProduct,
  ensureAffiliateCategoryPath, affiliateAsinsFor, getAffiliateArticle, getGoogleAdsConfig,
  type AutopilotRow, type AutopilotItemRow, type AutopilotCandidateInput,
} from "@velocity/db";
import { generateText, extractJson } from "../ai/generate";
import { importAmazonLink } from "./importProduct";
import { discoverAffiliateTrends, loadAffiliateTrendDepartments, loadAffiliateTrendNode, type DiscoverRequest } from "./trendsRun";
import { childNodes, type TrendDepartment, type TrendItem } from "./trends";
import { generateAffiliateContent, CONTENT_THINKING_BUDGET } from "./generateContent";
import { generateAffiliateArticle } from "./generateArticle";
import { isContentLang, isArticleKind, normalizeArticleContent } from "./articles";
import { attachStockImages } from "./stockImages";
import { matchesKeywordProfile, profileSignature } from "./keywordProfile";
import { attachIdeogramImages, ideogramImagesNeeded } from "./ideogramImages";
import { generateKeywordIdeas } from "../googleAds/keywordIdeas";
import { pinArticle, listPinterestBoards, createPinterestBoard } from "../social/pinterest";
import { publishAffiliateProduct, appBase } from "./publish";
import { publishAffiliateArticle } from "./articlePublish";
import {
  normalizeAutopilotSettings, nextRunAt, discoveryDue, rotate, candidateScore, excludeHit, bestTrendChild, parsePlan, planPrompt,
  categoryPath, screenPrompt, parseScreen, itemFailure, isQuotaError, isAiBusyError, runWasBad, AUTO_PAUSE_STREAK, FAILURE_BREAKER, pickBlogTarget, istanbulDayStart,
  istanbulMonthStart, nextIstanbulMonthStart, preselectKeywordIdeas, keywordScreenPrompt, parseKeywordScreen, discoveryKeywords, keywordForSource, nextBlogKeyword, keywordSeeds, KEYWORD_RULES_VERSION, ideogramImagesLeft, pinBoardDecision, KEYWORD_REFRESH_DAYS, type AutopilotPlan, type AutopilotSettings, type AutopilotState,
} from "./autopilot";
import { marketplaceLang } from "./content";
import type { AutopilotJob } from "./autopilotQueue";

/** Sunucu isteğine robot doğrulaması dönen pazaryerleri: scrape.do olmadan ürün alınamaz. */
const SCRAPE_ONLY = new Set(["amazon.com", "amazon.ca", "amazon.com.mx", "amazon.com.br"]);
// 40 üründe yanıt sınırına takılıp karar dönmüyordu.
const SCREEN_BATCH = 20;
const SCREEN_BATCHES_PER_RUN = 2;
/** Bu kadar uygun ürün bekliyorsa saatlik çalışmalarda yeniden eleme yapılmaz (AI kotası bloga kalsın). */
const APPROVED_POOL_ENOUGH = 30;
const VERIFY_BATCH = 20;
const PAUSE_MS = 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type HaltKind = "budget" | "quota" | "busy" | "stopped" | "config" | "blocked";
class Halt extends Error { constructor(public kind: HaltKind, message: string) { super(message); } }

interface Stats { failures: number; successes: number; discovered: number; approved: number; rejected: number; imported: number; contents: number; published: number; articles: number }

interface Ctx {
  tid: string; ap: AutopilotRow; runId: string; s: AutopilotSettings; state: AutopilotState; stats: Stats; streak: number;
  perCredit: number; used: { credits: number; aiCalls: number }; plan: AutopilotPlan | null; now: Date;
}

const log = (c: Ctx, msg: string, level: "info" | "warn" | "error" = "info") =>
  logAutopilotEvent(c.tid, c.runId, { at: new Date().toISOString(), level, msg: msg.slice(0, 500) }).catch(() => {});

async function spend(c: Ctx, credits: number, aiCalls: number) {
  if (!credits && !aiCalls) return;
  c.used.credits += credits; c.used.aiCalls += aiCalls;
  await bumpAutopilotRun(c.tid, c.runId, { credits, aiCalls });
}
function needCredit(c: Ctx) {
  if (c.perCredit && c.used.credits + c.perCredit > c.s.monthlyCredits) throw new Halt("budget", `Bu ayın scrape.do kredi sınırına ulaşıldı (${c.s.monthlyCredits}). Ay başında kendiliğinden devam eder.`);
}
function needAi(c: Ctx) {
  if (c.used.aiCalls >= c.s.monthlyAi) throw new Halt("budget", `Bu ayın yapay zeka çağrı sınırına ulaşıldı (${c.s.monthlyAi}). Ay başında kendiliğinden devam eder.`);
}
function aiHalt(msg: string | undefined) {
  if (isQuotaError(msg)) throw new Halt("quota", msg!);
  if (isAiBusyError(msg)) throw new Halt("busy", "Yapay zeka modelleri şu an yoğun; sonraki çalışmada devam edilecek.");
}
function scrapeHalt(msg: string | undefined) {
  if (msg && /kredi bitti/i.test(msg)) throw new Halt("config", msg);
}
async function checkStop(c: Ctx) {
  const cur = await getAutopilot(c.tid, c.ap.id);
  if (!cur || cur.status === "paused") throw new Halt("stopped", "Otomasyon kullanıcı tarafından durduruldu.");
}
const saveState = (c: Ctx) => updateAutopilot(c.tid, c.ap.id, { state: c.state as unknown as Record<string, unknown> });

async function aiJson(c: Ctx, prompt: { system: string; user: string }, maxTokens: number): Promise<unknown> {
  needAi(c);
  const cfg = await getActiveAiConfigForTenant(c.tid);
  if (!cfg) throw new Halt("config", "Yapay zeka bağlantısı yok. Araçlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın.");
  await spend(c, 0, 1);
  let text: string;
  try {
    text = await generateText({ ...cfg, tenantId: c.tid }, prompt.system, prompt.user, maxTokens, { feature: "affiliate-content", json: true, thinkingBudget: CONTENT_THINKING_BUDGET, timeoutMs: 120_000 });
  } catch (e) {
    aiHalt((e as Error).message);
    throw e;
  }
  return extractJson(text);
}

function succeed(c: Ctx) { c.stats.successes++; c.streak = 0; }

async function failItem(c: Ctx, item: AutopilotItemRow, msg: string) {
  const f = itemFailure(item.attempts, new Date());
  await updateAutopilotItem(c.tid, item.id, f.final
    ? { status: "error", errorFrom: item.status, attempts: f.attempts, nextAttemptAt: null, lastError: msg.slice(0, 500) }
    : { attempts: f.attempts, nextAttemptAt: f.nextAttemptAt, lastError: msg.slice(0, 500) });
  c.stats.failures++; c.streak++;
  await log(c, `${item.asin}: ${msg}${f.final ? " (3 denemeden sonra bırakıldı)" : ""}`, "warn");
}
const reject = async (c: Ctx, item: AutopilotItemRow, reason: string) => {
  await updateAutopilotItem(c.tid, item.id, { status: "rejected", rejectReason: reason.slice(0, 300), nextAttemptAt: null, lastError: null });
  c.stats.rejected++;
};
/** Üst üste hata: aşamayı keser (site ya da Amazon sorunluysa tüm ürünler boşa denenmesin). */
async function broken(c: Ctx, stage: string): Promise<boolean> {
  if (c.streak < FAILURE_BREAKER) return false;
  await log(c, `${stage} aşaması üst üste ${c.streak} hata aldığı için bu çalışmada kesildi.`, "error");
  return true;
}

// ── Aşamalar ────────────────────────────────────────────────────────────────

async function preflight(c: Ctx) {
  const [channel, settings, cfg, scraper, platforms] = await Promise.all([
    getChannel(c.tid, c.ap.channelId), getAffiliateSettings(c.tid), getActiveAiConfigForTenant(c.tid), getAffiliateScraperConfig(c.tid), listAffiliatePlatforms(c.tid),
  ]);
  if (!channel || channel.type !== "woocommerce" || channel.purpose !== "affiliate") throw new Halt("config", "Bu site affiliate türünde bir WooCommerce sitesi değil.");
  if (!cfg) throw new Halt("config", "Yapay zeka bağlantısı yok. Araçlar > Entegrasyonlar'dan bir AI anahtarı tanımlayın.");
  const platformTag = platforms.find((p) => p.domain === c.ap.marketplace)?.trackingTag;
  if (!channel.settings?.affiliate?.tags?.[c.ap.marketplace] && !platformTag && !settings.amazonTag) throw new Halt("config", "Amazon Ortaklık kimliği kayıtlı değil. Platformlar sayfasından ekleyin.");
  if (SCRAPE_ONLY.has(c.ap.marketplace) && !scraper.token) throw new Halt("config", `${c.ap.marketplace} için scrape.do anahtarı gerekiyor. Platformlar sayfasından ekleyin.`);
  c.perCredit = scraper.token ? (scraper.useSuper ? 10 : 1) : 0;
}

async function ensurePlan(c: Ctx) {
  const existing = c.ap.plan as unknown as AutopilotPlan | null;
  if (existing?.keywords?.length) { c.plan = existing; return; }
  await log(c, `“${c.ap.topic}” konusu için plan hazırlanıyor.`);
  let departments: TrendDepartment[] = [];
  needCredit(c);
  const deps = await loadAffiliateTrendDepartments(c.tid, c.ap.marketplace).catch(() => null);
  if (deps?.ok) departments = deps.departments;
  const raw = await aiJson(c, planPrompt(c.ap.topic, marketplaceLang(c.ap.marketplace), c.ap.lang, departments), 3000);
  const plan = parsePlan(raw, departments);
  if (!plan) throw new Error("Yapay zeka geçerli bir plan üretemedi.");
  // Trend takibi için departmandan konuya iner (her seviye 7 gün önbellekli).
  for (const dept of plan.departments) {
    const path = [dept];
    let parentKids: TrendDepartment[] | null = null;
    let matched = false;
    for (let depth = 0; depth < 3; depth++) {
      needCredit(c);
      const node = await loadAffiliateTrendNode(c.tid, c.ap.marketplace, path[path.length - 1]).catch(() => null);
      if (!node?.ok) break;
      if (!node.cached) await spend(c, c.perCredit, 0);
      const kids = childNodes(node.links, path, parentKids);
      const best = bestTrendChild(kids, c.ap.topic, plan.keywords);
      if (!best) break;
      path.push(best.slug); parentKids = kids; matched = true;
    }
    if (matched) plan.trendNodes.push(path[path.length - 1]);
  }
  await updateAutopilot(c.tid, c.ap.id, { plan: plan as unknown as Record<string, unknown> });
  c.plan = plan;
  await log(c, `Plan hazır: ${plan.keywords.length} arama kelimesi, ${plan.categories.length} kategori, ${plan.trendNodes.length} trend listesi.`);
}

/** Google Ads bağlıysa aylık kelime araştırması. Bağlı değilse ya da hata alırsa otomasyon AI planıyla sürer. */
async function ensureKeywords(c: Ctx) {
  const plan = c.plan!;
  const profile = c.s.keywordProfile;
  const signature = profileSignature(profile);
  if (plan.seoKeywordsVersion === KEYWORD_RULES_VERSION && (plan.seoKeywordsProfile ?? "") === signature && plan.seoKeywordsAt && c.now.getTime() - new Date(plan.seoKeywordsAt).getTime() < KEYWORD_REFRESH_DAYS * 86400_000) return;
  const cfg = await getGoogleAdsConfig(c.tid);
  if (!cfg) return;
  let ideas;
  try {
    const all = await generateKeywordIdeas(cfg, keywordSeeds(plan.keywords, c.ap.topic, c.s.blogStyle), c.ap.marketplace);
    const matched = all.filter((k) => matchesKeywordProfile(k, profile));
    ideas = preselectKeywordIdeas(matched, plan.exclude, 80, profile.volume.min ?? (profile.volume.max != null ? 0 : 50));
    if (signature) await log(c, `Kelime profili: ${all.length} kelimeden ${matched.length} tanesi ölçütlere uydu.`, matched.length ? "info" : "warn");
  } catch (e) {
    await log(c, `Anahtar Kelime Planlayıcı'dan veri alınamadı: ${(e as Error).message}`, "warn");
    return;
  }
  if (ideas.length) {
    const raw = await aiJson(c, keywordScreenPrompt(c.ap.topic, ideas.map((i) => i.text)), 4000);
    plan.seoKeywords = parseKeywordScreen(raw, ideas);
  } else plan.seoKeywords = [];
  plan.seoKeywordsAt = c.now.toISOString();
  plan.seoKeywordsVersion = KEYWORD_RULES_VERSION;
  plan.seoKeywordsProfile = signature;
  await updateAutopilot(c.tid, c.ap.id, { plan: plan as unknown as Record<string, unknown> });
  await log(c, `Anahtar Kelime Planlayıcı: ${plan.seoKeywords?.length ?? 0} kelime seçildi.`);
}

async function discover(c: Ctx, counts: Record<string, number>) {
  const plan = c.plan!;
  if (!discoveryDue(c.s, c.state, (counts.candidate ?? 0) + (counts.approved ?? 0), c.now)) return;
  const filters = { reviewsMin: c.s.minReviews, ratingMin: c.s.minRating, excludeSponsored: true, titleExclude: plan.exclude.join(",") };
  const reqs: { source: string; req: DiscoverRequest }[] = [];
  const kw = rotate(discoveryKeywords(plan), c.state.keywordCursor ?? 0, 2);
  for (const keyword of kw.picked) reqs.push({ source: `Arama: ${keyword}`, req: { mode: "search", marketplace: c.ap.marketplace, keyword, sort: "exact-aware-popularity-rank", pages: 1, filters } });
  const node = rotate(plan.trendNodes, c.state.nodeCursor ?? 0, 1);
  for (const category of node.picked) {
    for (const [list, label] of [["bestsellers", "Çok Satanlar"], ["movers-and-shakers", "Yükselenler"]] as const) {
      reqs.push({ source: `${label}: ${category}`, req: { mode: "list", marketplace: c.ap.marketplace, list, category, filters } });
    }
  }
  let added = 0;
  for (const { source, req } of reqs) {
    await checkStop(c);
    needCredit(c);
    const r = await discoverAffiliateTrends(c.tid, req).catch((e) => ({ ok: false as const, error: (e as Error).message }));
    if (!r.ok) { c.stats.failures++; scrapeHalt(r.error); await log(c, `${source}: ${r.error}`, "warn"); continue; }
    await spend(c, r.view.credits, 0);
    const items: AutopilotCandidateInput[] = r.view.rows.filter((i: TrendItem) => i.title).map((i: TrendItem) => ({
      asin: i.asin, title: i.title!.slice(0, 400), image: i.image, source: source.slice(0, 120), score: candidateScore(i),
    }));
    added += await upsertAutopilotCandidates(c.tid, c.ap.id, items);
    c.stats.successes++;
  }
  c.stats.discovered += added;
  c.state.lastDiscoverAt = c.now.toISOString();
  c.state.keywordCursor = kw.cursor;
  c.state.nodeCursor = node.cursor;
  await saveState(c);
  await log(c, `Amazon tarandı: ${added} yeni aday bulundu.`);
}

async function screen(c: Ctx) {
  const plan = c.plan!;
  for (let b = 0; b < SCREEN_BATCHES_PER_RUN; b++) {
    const batch = await listAutopilotItems(c.tid, c.ap.id, ["candidate"], SCREEN_BATCH);
    if (!batch.length) return;
    await checkStop(c);
    const open: AutopilotItemRow[] = [];
    for (const it of batch) {
      const hit = excludeHit(it.title, plan.exclude);
      if (hit) await reject(c, it, `Hariç tutulan ifade: ${hit}`); else open.push(it);
    }
    if (!open.length) continue;
    let raw: unknown;
    try {
      raw = await aiJson(c, screenPrompt(c.ap.topic, plan, open.map((i) => i.title)), 4000);
    } catch (e) {
      if (e instanceof Halt) throw e;
      c.stats.failures++;
      await log(c, `Uygunluk elemesi tamamlanamadı: ${(e as Error).message}`, "warn");
      return;
    }
    const verdicts = parseScreen(raw, open.length, plan.categories.length);
    let approved = 0;
    for (let i = 0; i < open.length; i++) {
      const it = open[i]; const v = verdicts.get(i);
      if (!v) {
        // Yanıtta yok: kabul edilmez, en çok 3 kez yeniden sorulur.
        const f = itemFailure(it.attempts, new Date());
        if (f.final) await reject(c, it, "Yapay zeka bu ürün için karar vermedi.");
        else await updateAutopilotItem(c.tid, it.id, { attempts: f.attempts, nextAttemptAt: f.nextAttemptAt });
        continue;
      }
      if (!v.ok) { await reject(c, it, v.reason); continue; }
      await updateAutopilotItem(c.tid, it.id, { status: "approved", attempts: 0, nextAttemptAt: null, niche: v.category != null ? categoryPath(plan, v.category) : [] });
      approved++;
    }
    c.stats.approved += approved;
    succeed(c);
    await log(c, `${open.length} aday değerlendirildi: ${approved} ürün konuya uygun.`);
  }
}

async function importStage(c: Ctx, limit: number) {
  const items = await listAutopilotItems(c.tid, c.ap.id, ["approved"], limit);
  if (!items.length) return;
  const existing = await affiliateAsinsFor(c.tid, c.ap.marketplace, items.map((i) => i.asin));
  for (const it of items) {
    await checkStop(c);
    const known = existing[it.asin];
    if (known && (await getAffiliateProduct(c.tid, known))?.product.title) {
      await updateAutopilotItem(c.tid, it.id, { status: "imported", productId: known, preexisting: true, attempts: 0, nextAttemptAt: null, lastError: null });
      c.stats.imported++; succeed(c);
      continue;
    }
    needCredit(c);
    const r = await importAmazonLink(c.tid, `https://www.${c.ap.marketplace}/dp/${it.asin}`).catch((e) => ({ ok: false as const, error: (e as Error).message, id: undefined, via: undefined, status: undefined }));
    if (r.via === "scrapedo") await spend(c, c.perCredit, 0);
    if (r.ok && r.id) {
      await updateAutopilotItem(c.tid, it.id, { status: "imported", productId: r.id, attempts: 0, nextAttemptAt: null, lastError: null });
      c.stats.imported++; succeed(c);
    } else {
      scrapeHalt(r.error);
      await failItem(c, it, r.error ?? "Ürün alınamadı.");
      if (r.status === "blocked" && c.streak >= 2) throw new Halt("blocked", "Amazon robot doğrulaması gösteriyor; bu çalışmada ürün alımı durduruldu.");
      if (await broken(c, "Ürün alma")) return;
    }
    await sleep(PAUSE_MS);
  }
  await log(c, `Ürün alımı tamamlandı (${c.stats.imported}).`);
}

async function verifyStage(c: Ctx) {
  const plan = c.plan!;
  const items = await listAutopilotItems(c.tid, c.ap.id, ["imported"], VERIFY_BATCH);
  if (!items.length) return;
  await checkStop(c);
  const open: { item: AutopilotItemRow; line: string; categorize: boolean }[] = [];
  for (const it of items) {
    const d = it.productId ? await getAffiliateProduct(c.tid, it.productId) : null;
    if (!d?.product.title) { await failItem(c, it, "Ürün bilgisi bulunamadı."); continue; }
    const p = d.product;
    if (p.primaryId) { await reject(c, it, "Başka bir ürünün teklifi."); continue; }
    if (p.unavailableSince) { await reject(c, it, "Amazon'da satışta değil."); continue; }
    if (!p.images.length) { await reject(c, it, "Ürün görseli yok."); continue; }
    const hit = excludeHit(p.title, plan.exclude);
    if (hit) { await reject(c, it, `Hariç tutulan ifade: ${hit}`); continue; }
    const brand = d.brandName || p.rawBrand;
    open.push({ item: it, categorize: !it.preexisting, line: [p.title, brand && `Brand: ${brand}`, p.categoryPath.length && `Amazon path: ${p.categoryPath.join(" > ")}`, p.features.length && `Features: ${p.features.slice(0, 3).join("; ").slice(0, 400)}`].filter(Boolean).join(" | ") });
  }
  if (!open.length) return;
  let raw: unknown;
  try {
    raw = await aiJson(c, screenPrompt(c.ap.topic, plan, open.map((o) => o.line)), 3000);
  } catch (e) {
    if (e instanceof Halt) throw e;
    c.stats.failures++;
    await log(c, `Son kontrol tamamlanamadı: ${(e as Error).message}`, "warn");
    return;
  }
  const verdicts = parseScreen(raw, open.length, plan.categories.length);
  let passed = 0;
  for (let i = 0; i < open.length; i++) {
    const { item, categorize } = open[i]; const v = verdicts.get(i);
    if (!v) { await failItem(c, item, "Yapay zeka son kontrolde karar vermedi."); continue; }
    if (!v.ok) { await reject(c, item, `Son kontrol: ${v.reason}`); continue; }
    const niche = v.category != null ? categoryPath(plan, v.category) : item.niche.length ? item.niche : categoryPath(plan, 0);
    if (categorize) {
      const categoryId = await ensureAffiliateCategoryPath(c.tid, niche, "autopilot");
      if (categoryId) await updateAffiliateProduct(c.tid, item.productId!, { categoryId });
    }
    await updateAutopilotItem(c.tid, item.id, { status: "verified", niche, attempts: 0, nextAttemptAt: null, lastError: null });
    passed++; succeed(c);
  }
  await log(c, `Son kontrol: ${passed} ürün kategorisine yerleştirildi.`);
}

async function contentStage(c: Ctx, limit: number) {
  const items = await listAutopilotItems(c.tid, c.ap.id, ["verified"], limit);
  for (const it of items) {
    await checkStop(c);
    if (!it.productId) { await reject(c, it, "Ürün panelden silinmiş."); continue; }
    const has = await getAffiliateContent(c.tid, it.productId, c.ap.lang, "page");
    if (!has) {
      needAi(c);
      await spend(c, 0, 1);
      const keyword = keywordForSource(it.source, c.plan!);
      const style = keyword ? { guidance: `Primary SEO keyword for this page: "${keyword}". Use it naturally in the SEO title, the meta description and the first paragraph of the review. Do not stuff it.` } : undefined;
      const r = await generateAffiliateContent(c.tid, it.productId, c.ap.lang, "page", { style }).catch((e) => ({ ok: false as const, error: (e as Error).message, needsForce: false }));
      if (!r.ok && !r.needsForce) {
        aiHalt(r.error);
        await failItem(c, it, r.error ?? "İçerik üretilemedi.");
        if (await broken(c, "İçerik")) return;
        continue;
      }
    }
    await updateAutopilotItem(c.tid, it.id, { status: "content", attempts: 0, nextAttemptAt: null, lastError: null });
    c.stats.contents++; succeed(c);
  }
  if (items.length) await log(c, `İçerik üretimi: ${c.stats.contents} ürün hazır.`);
}

async function publishStage(c: Ctx, limit: number) {
  const items = await listAutopilotItems(c.tid, c.ap.id, ["content"], limit);
  for (const it of items) {
    await checkStop(c);
    if (!it.productId) { await reject(c, it, "Ürün panelden silinmiş."); continue; }
    const r = await publishAffiliateProduct(c.tid, it.productId, c.ap.channelId).catch((e) => ({ ok: false as const, error: (e as Error).message, warning: undefined }));
    if (r.ok) {
      await updateAutopilotItem(c.tid, it.id, { status: "published", publishedAt: new Date(), attempts: 0, nextAttemptAt: null, lastError: null });
      c.stats.published++; succeed(c);
      if (r.warning) await log(c, `${it.asin}: ${r.warning}`, "warn");
    } else {
      await failItem(c, it, r.error ?? "Yayınlanamadı.");
      if (await broken(c, "Yayın")) return;
    }
    await sleep(PAUSE_MS);
  }
  if (items.length) await log(c, `Sitede ${c.stats.published} ürün yayınlandı.`);
}

async function publishPending(c: Ctx) {
  const pending = c.state.pendingArticle!;
  await checkStop(c);
  const r = await publishAffiliateArticle(c.tid, pending.id, c.ap.channelId, { status: "publish", publishMissing: false, disclosure: true }).catch((e) => ({ ok: false as const, error: (e as Error).message, warning: undefined, link: undefined }));
  if (r.ok) {
    await markAutopilotItemsInArticle(c.tid, pending.itemIds);
    delete c.state.pendingArticle; delete c.state.articleRetryAt;
    c.state.lastArticleAt = c.now.toISOString();
    c.state.articleCount = (c.state.articleCount ?? 0) + 1;
    c.stats.articles++; succeed(c);
    await log(c, `Blog yazısı yayınlandı${r.link ? `: ${r.link}` : "."}`);
    if (r.link && c.s.pinterestAccountId) c.state.pendingPins = [...(c.state.pendingPins ?? []), { articleId: pending.id, link: r.link, tries: 0, board: pending.category }];
    if (r.warning) await log(c, r.warning, "warn");
  } else {
    c.stats.failures++;
    const tries = pending.tries + 1;
    c.state.articleRetryAt = new Date(c.now.getTime() + 12 * 3600_000).toISOString();
    if (tries >= 3) delete c.state.pendingArticle; else c.state.pendingArticle = { ...pending, tries };
    await log(c, `Blog yazısı yayınlanamadı: ${r.error}`, "warn");
  }
  await saveState(c);
}

async function blogStage(c: Ctx) {
  for (let i = 0; i < c.s.articlesPerHour; i++) {
    await checkStop(c);
    if (!(await writeArticle(c))) return;
  }
}

/** Bir blog yazısı üretir ve yayınlar. Dönen false: bu saat başka yazı denenmesin. */
async function writeArticle(c: Ctx): Promise<boolean> {
  if (c.state.articleRetryAt && new Date(c.state.articleRetryAt) > c.now) return false;
  if (c.state.pendingArticle) { await publishPending(c); return !c.state.pendingArticle; }
  if (!isContentLang(c.ap.lang)) return false;
  if (c.s.blogStyle === "diy" && c.s.imageSource === "ideogram" && ideogramImagesLeft(c.s, c.state, c.now) < 10 && !(await getImageProviderKeysForTenant(c.tid)).pexels) {
    await log(c, `Bu ayın Ideogram görsel sınırı doldu (${c.s.monthlyImages}); görselsiz yazı çıkmasın diye blog bekliyor. Otopilot > Ayarlar'dan artırabilirsiniz.`, "warn");
    return false;
  }
  const keyword = nextBlogKeyword(c.plan!, c.state.usedKeywords ?? [], c.s.blogStyle === "diy");
  const pick = pickBlogTarget(await listAutopilotBlogItems(c.tid, c.ap.id), c.state.articleCount ?? 0, c.s.blogStyle, !!keyword);
  if (!pick) { await log(c, "Blog yazısı için kategorisi belli yayında ürün yok; ürün gelince yazılacak."); return false; }
  needAi(c);
  await spend(c, 0, 1);
  const r = await generateAffiliateArticle(c.tid, {
    kind: pick.kind, lang: c.ap.lang, productIds: pick.items.map((i) => i.productId),
    options: { topic: keyword?.text ?? `${pick.category} (${c.ap.topic})`, focusKeyword: keyword?.text ?? pick.category, keywords: keyword?.related ?? [], words: pick.kind === "project" ? 900 : 1400, publishStatus: "publish", sites: [c.ap.channelId], featuredImage: true, internalLinks: true, disclosure: true },
  });
  if (!r.ok || !r.id) {
    aiHalt(r.error);
    c.stats.failures++;
    c.state.articleRetryAt = new Date(c.now.getTime() + 50 * 60_000).toISOString();
    await saveState(c);
    await log(c, `Blog yazısı üretilemedi: ${r.error}`, "warn");
    return false;
  }
  // Yazı kaydı önce state'e: yayın yarıda kesilirse ikinci yazı üretilmez.
  c.state.pendingArticle = { id: r.id, itemIds: pick.items.map((i) => i.id), tries: 0, category: pick.category };
  if (keyword) c.state.usedKeywords = [...(c.state.usedKeywords ?? []), keyword.text].slice(-500);
  await saveState(c);
  const aiHero = pick.kind === "project" && c.s.imageSource === "ideogram" ? await ideogramStage(c, r.id) : false;
  if (!(await attachStockImages(c.tid, r.id, c.plan!.keywords[0]).catch(() => false)) && !aiHero) await log(c, "Yazı için stok görsel bulunamadı (Entegrasyonlar'da Pexels anahtarı var mı?).", "warn");
  await saveState(c);
  await publishPending(c);
  return !c.state.pendingArticle;
}

/** DIY yazısına sıralı Ideogram görselleri. Sınır/anahtar sorununda yazı durmaz; eksikler stok görselle tamamlanır. */
async function ideogramStage(c: Ctx, articleId: string): Promise<boolean> {
  const a = await getAffiliateArticle(c.tid, articleId);
  if (!a || !isArticleKind(a.kind)) return false;
  const need = ideogramImagesNeeded(normalizeArticleContent(a.data, a.kind, a.productIds, a.lang));
  if (need > ideogramImagesLeft(c.s, c.state, c.now)) { await log(c, `Bu ayın Ideogram görsel sınırı doldu (${c.s.monthlyImages}); stok görsel kullanıldı.`, "warn"); return false; }
  const r = await attachIdeogramImages(c.tid, articleId);
  if (r.made) {
    const month = c.now.toISOString().slice(0, 7);
    c.state.imageUsage = { month, count: (c.state.imageUsage?.month === month ? c.state.imageUsage.count : 0) + r.made };
    await saveState(c);
    await log(c, `Ideogram ile ${r.made} görsel üretildi.`);
  }
  if (r.error) await log(c, `Ideogram görsellerinde sorun: ${r.error}`, "warn");
  return !!r.content?.hero?.ai;
}

/** Yayınlanan yazıları Pinterest'e gönderir. Yalnız stok kapak görseli olan yazı pinlenir (Amazon görseli pinlenmez). */
async function pinStage(c: Ctx) {
  const queue = c.state.pendingPins ?? [];
  if (!queue.length || !c.s.pinterestAccountId) return;
  const left: typeof queue = [];
  let boards: { id: string; name: string }[] | null = null;
  let trialAccess = false;
  for (const p of queue) {
    if (trialAccess) { left.push(p); continue; }
    await checkStop(c);
    const a = await getAffiliateArticle(c.tid, p.articleId);
    const content = a && isArticleKind(a.kind) ? normalizeArticleContent(a.data, a.kind, a.productIds, a.lang) : null;
    if (!content?.hero) { await log(c, "Yazının kapak görseli olmadığı için Pinterest'e gönderilmedi.", "warn"); continue; }
    const imageUrl = content.hero.url.startsWith("/") ? (appBase() ? appBase() + content.hero.url : "") : content.hero.url;
    if (!imageUrl) { await log(c, "Kapak görselinin https adresi yok; Pinterest'e gönderilmedi.", "warn"); continue; }
    let boardId = c.s.pinterestBoardId;
    if (!boardId) {
      try {
        boards ??= await listPinterestBoards(c.tid, c.s.pinterestAccountId);
        // DIY yazısı ürün kategorisini değil projeyi anlatır → konu panosuna gider.
        const d = pinBoardDecision(c.s.blogStyle === "diy" ? "" : (p.board ?? c.ap.topic), c.ap.topic, boards, Object.keys(c.state.pinBoards ?? {}).length);
        let chosen: { id: string; name: string };
        if ("create" in d) {
          chosen = await createPinterestBoard(c.tid, c.s.pinterestAccountId, { name: d.create, description: c.ap.topic });
          boards.push(chosen);
          await log(c, `Pinterest'te yeni pano açıldı: ${chosen.name}`);
        } else chosen = { id: d.boardId, name: d.name };
        c.state.pinBoards = { ...(c.state.pinBoards ?? {}), [d.key]: chosen };
        boardId = chosen.id;
      } catch (e) {
        await log(c, `Pinterest panosu hazırlanamadı (izin için hesabı Sosyal Medya'dan yeniden bağlayın): ${(e as Error).message}`, "warn");
        // İzin eksikse yazı kaybolmasın: hesap yeniden bağlanana kadar sırada bekler.
        if (/permission|scope/i.test((e as Error).message)) left.push(p);
        else if (p.tries < 2) left.push({ ...p, tries: p.tries + 1 });
        continue;
      }
    }
    const r = await pinArticle(c.tid, {
      accountId: c.s.pinterestAccountId, boardId, articleId: p.articleId, title: content.title, description: content.metaDescription || content.title,
      link: p.link, imageUrl, alt: content.title,
    });
    if (r.ok) { if (!r.skipped) await log(c, `Pinterest'e gönderildi: ${content.title}`); continue; }
    // Pinterest uygulaması onay bekliyorsa pin kaybolmaz; onay gelince sıradakiler gönderilir.
    if (/trial access/i.test(r.error ?? "")) {
      trialAccess = true;
      left.push(p);
      await log(c, "Pinterest uygulaması henüz deneme erişiminde (Trial); Standard erişim onayı gelene kadar pinler sırada bekliyor.", "warn");
      continue;
    }
    await log(c, `Pinterest'e gönderilemedi: ${r.error}`, "warn");
    if (p.tries < 2) left.push({ ...p, tries: p.tries + 1 });
  }
  c.state.pendingPins = left;
  await saveState(c);
}

// ── Sürücü ──────────────────────────────────────────────────────────────────

export async function runAutopilot(job: AutopilotJob): Promise<void> {
  const { tenantId: tid, autopilotId } = job;
  const ap = await getAutopilot(tid, autopilotId);
  if (!ap || ap.status === "paused" || ap.status === "auto_paused") return;
  const now = new Date();
  const s = normalizeAutopilotSettings(ap.settings);
  const runId = await startAutopilotRun(tid, ap.id, job.trigger);
  // Sonraki çalışma BAŞTA yazılır: iş ölürse cron aynı otomasyonu sürekli yeniden başlatmasın.
  await updateAutopilot(tid, ap.id, { status: "active", pauseReason: null, lastRunAt: now, nextRunAt: nextRunAt(now, Math.random()) });
  const used = await autopilotMonthUsage(tid, ap.id, istanbulMonthStart(now));
  const c: Ctx = {
    tid, ap, runId, s, state: { ...(ap.state as AutopilotState) }, streak: 0, perCredit: 0, used, plan: null, now,
    stats: { failures: 0, successes: 0, discovered: 0, approved: 0, rejected: 0, imported: 0, contents: 0, published: 0, articles: 0 },
  };
  let halt: Halt | null = null;
  let crash: string | null = null;
  try {
    await preflight(c);
    await ensurePlan(c);
    await ensureKeywords(c);
    await discover(c, await countAutopilotItems(tid, ap.id));
    // Önce blog: ürün tarafındaki bir sorun ya da kota yazıları durdurmasın.
    await blogStage(c);
    await pinStage(c);
    const pool = await countAutopilotItems(tid, ap.id);
    if ((pool.approved ?? 0) < APPROVED_POOL_ENOUGH) await screen(c);
    const quota = s.productsPerHour;
    if (quota > 0 && c.used.aiCalls < s.monthlyAi * 0.7) {
      const counts = await countAutopilotItems(tid, ap.id);
      await importStage(c, Math.max(0, quota - (counts.imported ?? 0) - (counts.verified ?? 0) - (counts.content ?? 0)));
      await verifyStage(c);
      await contentStage(c, quota);
      await publishStage(c, quota);
    } else if (quota > 0) {
      await log(c, "Aylık yapay zeka sınırının çoğu kullanıldı; kalan hak blog yazılarına ayrıldı, ürün eklenmedi.");
    }
  } catch (e) {
    if (e instanceof Halt) halt = e; else crash = (e as Error).message || "Beklenmeyen hata.";
  }

  await saveState(c).catch(() => {});
  if (halt) await log(c, halt.message, halt.kind === "stopped" || halt.kind === "busy" ? "info" : "error");
  if (crash) await log(c, crash, "error");

  const blocked = halt?.kind === "blocked";
  const bad = !!crash || blocked || runWasBad(c.stats);
  const streak = bad ? ap.failStreak + 1 : 0;
  const patch: Parameters<typeof updateAutopilot>[2] = { failStreak: streak, lastError: crash ?? (blocked ? halt!.message : null) };
  const current = await getAutopilot(tid, ap.id);
  if (current && current.status !== "paused") {
    if (halt?.kind === "budget" || halt?.kind === "quota") {
      Object.assign(patch, { status: "waiting", pauseReason: halt.message, nextRunAt: nextIstanbulMonthStart(now) });
    } else if (halt?.kind === "config") {
      Object.assign(patch, { status: "auto_paused", pauseReason: halt.message, lastError: halt.message });
    } else if (streak >= AUTO_PAUSE_STREAK) {
      const reason = `Üst üste ${streak} çalışma hatayla bitti; güvenlik için durduruldu. Son hata: ${crash ?? halt?.message ?? "çok sayıda ürün işlemi başarısız"}`;
      Object.assign(patch, { status: "auto_paused", pauseReason: reason.slice(0, 500) });
      await log(c, reason, "error");
    }
  }
  await updateAutopilot(tid, ap.id, patch);
  await finishAutopilotRun(tid, runId, {
    status: crash ? "error" : halt ? "stopped" : "done", stopReason: crash ?? halt?.message ?? null, stats: c.stats as unknown as Record<string, number>,
  });
}
