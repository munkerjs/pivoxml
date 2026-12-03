import "./env"; // .env.local/.env yükle — @velocity/db'den ÖNCE olmalı
// Güvenlik kilidi (2026-11-21 olayı): yerel worker, yerel veritabanındaki GERÇEK site/pazaryeri bağlantılarıyla canlı
// mağazalara eski fiyat/stok yazdı. Üretim dışında yalnız WORKER_ALLOW_LOCAL=1 ile açıkça başlatılır.
if (process.env.NODE_ENV !== "production" && process.env.WORKER_ALLOW_LOCAL !== "1") {
  console.error("[worker] Yerelde varsayılan KAPALI. Gerçek sitelere yazabilir; bilerek açmak için WORKER_ALLOW_LOCAL=1 verin.");
  process.exit(0);
}
import { writeMonitorScheduler } from "../src/lib/syncMonitor/telemetry";
import { Worker, type ConnectionOptions } from "bullmq";
import * as cron from "cron-parser";
import { expireExcelOffers, listScheduledFeeds, listScheduledTargets, listScheduledBlogPlans, listScheduledVisibilityTargets, setVisibilityLastRun, listTenantsWithManualSync, setManualSyncLastRun, setScrapeTargetLastRun, listWatchTargets, setTargetLastWatch, listTargetsNeedingVerify, claimTargetsNeedingDiscovery, purgeExpiredMscTrash, listTenantsWithAutoProcurement, listScheduledExportFeeds, setExportLastRun, listExportsToRegenForFeed, listSubscriptionsForMailCron, markSubscriptionMailSent, getPlatformSettings, listChannelsForOrderSync, listPendingSitePublications, listOpenMpBatchPublications, purgeChannelSyncLogsOlderThan, setFeedLastRun, setBlogPlanRun, setPurchasingAutoLastRun } from "@velocity/db";
import { generateExportXml } from "../src/lib/exportFeeds/generate";
import { syncChannelOrders } from "../src/lib/orders/sync";
import { SHIP_SOON_HOURS } from "../src/lib/orders/shipDeadline";
import { sendTemplateMail } from "../src/lib/mail-send";
import { runAutoProcurement } from "../src/lib/purchasing/autoRun";
import { connection, FEED_QUEUE, WORKER_HEARTBEAT_KEY, enqueueFeedRun, type FeedRunJob } from "../src/lib/feeds/queue";
import { runFeedPipeline } from "../src/lib/feeds/runEngine";
import { SCRAPE_QUEUE, enqueueScrape, type ScrapeJob } from "../src/lib/scraper/queue";
import { runScrapeTarget } from "../src/lib/scraper/engine";
import { runDiscovery, runVerifyBatch } from "../src/lib/scraper/discover";
import { BLOG_QUEUE, enqueueBlogGenerate, type BlogJob } from "../src/lib/blog/queue";
import { runBlogPlan } from "../src/lib/blog/runPlan";
import { VISIBILITY_QUEUE, enqueueVisibility, type VisibilityJob } from "../src/lib/aiVisibility/queue";
import { runVisibilityTarget } from "../src/lib/aiVisibility/runEngine";
import { MANUAL_SYNC_QUEUE, enqueueManualSync, type ManualSyncJob } from "../src/lib/manualSync/queue";
import { runManualSync } from "../src/lib/manualSync/run";
import { BULK_PUBLISH_QUEUE, type BulkPublishJob } from "../src/lib/bulkPublish/queue";
import { runBulkPublish } from "../src/lib/bulkPublish/run";
import { IMAGE_STUDIO_QUEUE, type ImageStudioJob } from "../src/lib/imageStudio/queue";
import { runImageStudio } from "../src/lib/imageStudio/run";
import { PRODUCT_VIDEO_QUEUE, type ProductVideoRunJob } from "../src/lib/productVideo/queue";
import { runProductVideo } from "../src/lib/productVideo/run";
import { SEO_QUEUE, scheduleSeoPlans, type SeoJob } from "../src/lib/seo/queue";
import { runSeoItem } from "../src/lib/seo/engine";
import { SITE_FEED_QUEUE, scheduleSiteFeeds, type SiteFeedJob } from "../src/lib/siteFeeds/queue";
import { runSiteFeedJob } from "../src/lib/siteFeeds/run";
import { syncManyPublished, reconcileMarketplaceBatches } from "../src/lib/msc/publishCore";
import { runDailyManualFx, istanbulClock } from "../src/lib/fx/manualFx";
import { COMPETITION_QUEUE, enqueueCompetition, pendingFullKey, type CompetitionJob } from "../src/lib/competition/queue";
import { runCompetition } from "../src/lib/competition/run";
import { COMPAT_AI_QUEUE, enqueueCompatAi, type CompatAiJob } from "../src/lib/compat/aiQueue";
import { runCompatAi } from "../src/lib/compat/aiRun";
import { listCompatAiTenantSettings } from "@velocity/db";
import { listAffiliateRefreshTenants, listDueAutopilots, listDueMpStoreChannels, listMpScheduledChannels, listPendingMscIdsForChannel, setChannelSettings } from "@velocity/db";
import { refreshMpStore } from "../src/lib/marketplace/storeMirror";
import { listDueGscInspections, listDueGscSites, listDueSiteHealth, listDueSeoAutopilots, listDueBlogAutopilots } from "@velocity/db";
import { runBlogAutopilot } from "../src/lib/blogAutopilot/run";
import { blogAutopilotDueToday } from "../src/lib/blogAutopilot/core";
import { listReconcileAutoChannels } from "@velocity/db";
import { runAutoAdopt } from "../src/lib/reconcile/auto";
import { isAutoAdoptDue } from "../src/lib/reconcile/autoSchedule";
import { listStrayCheckChannels } from "@velocity/db";
import { runStrayCheck } from "../src/lib/siteStray/run";
import { isStrayCheckDue } from "../src/lib/siteStray/core";
import { inspectGscSite, syncGscSite } from "../src/lib/searchConsole/sync";
import { runSiteHealth } from "../src/lib/siteHealth/run";
import { runSeoAutopilot } from "../src/lib/seoAutopilot/run";
import { istanbulDay } from "../src/lib/seoAutopilot/core";
import { mpScheduleDue, normalizeMpSchedule, withMpWindow } from "../src/lib/marketplace/schedule";
import { runAffiliateRefresh } from "../src/lib/affiliate/refresh";
import { AUTOPILOT_QUEUE, enqueueAutopilot, type AutopilotJob } from "../src/lib/affiliate/autopilotQueue";
import { runAutopilot } from "../src/lib/affiliate/autopilotRun";
import { getCompetitionSettings, listCompetitionTenantSettings, listProductWatchEvents, createNotification, listShipDeadlineOrders } from "@velocity/db";
import { buildWatchDigests } from "../src/lib/productWatch/digest";

import {GROWTH_QUEUE,scheduleGrowth,type GrowthJob} from "../src/lib/growth/queue";
import {analyzeSite,monitorSite} from "../src/lib/growth/service";
const growthWorker=new Worker<GrowthJob>(GROWTH_QUEUE,async job=>{
 const {tenantId,channelId,kind}=job.data;
 if(kind==='analysis')await analyzeSite(tenantId,channelId,true);
 else await monitorSite(tenantId,channelId);
},{connection:connection as unknown as ConnectionOptions,concurrency:2,lockDuration:600000,maxStalledCount:0});
growthWorker.on('error',()=>console.error('[growth-worker] Kuyruk bağlantı hatası.'));
growthWorker.on('failed',job=>console.error('[growth-worker] İşlem tamamlanamadı.',job?.id));
let growthScheduling=false;
setInterval(async()=>{
 if(growthScheduling)return;
 growthScheduling=true;
 try{await scheduleGrowth();}catch{console.error('[growth-scheduler] Zamanlama tamamlanamadı.');}
 finally{growthScheduling=false;}
},60000);

const GLOBAL_CONCURRENCY = Number(process.env.FEED_WORKER_CONCURRENCY ?? 4);
const seoWorker = new Worker<SeoJob>(SEO_QUEUE, async job => {
  await runSeoItem(job.data.tenantId, job.data.itemId);
}, { connection: connection as unknown as ConnectionOptions, concurrency: 3, lockDuration: 600_000, maxStalledCount: 1 });
seoWorker.on("error", error => console.error("[seo-worker]", error.message));
// Site XML feedleri (Google/Akakçe): senkron + üretim. Kanal+mod başına tek iş; 20 sn'de bir zamanlayıcı
// (değişiklik → ~30-50 sn içinde feed'de).
const siteFeedWorker = new Worker<SiteFeedJob>(SITE_FEED_QUEUE, async job => {
  await runSiteFeedJob(job.data);
}, { connection: connection as unknown as ConnectionOptions, concurrency: 2, lockDuration: 600_000, maxStalledCount: 1 });
siteFeedWorker.on("error", error => console.error("[site-feed-worker]", error.message));
// Kaynaksız dövizli ürünler: TCMB kuru günde bir (İstanbul 16:00 sonrası) → TL satış fiyatı kurla yürür.
let manualFxRunning = false;
setInterval(async () => {
  if (manualFxRunning) return;
  manualFxRunning = true;
  try {
    const r = await runDailyManualFx(connection);
    if (r.ran) console.log(`[manual-fx] Kur güncellendi: ${r.cards ?? 0} kart.`);
  } catch (e) { console.error("[manual-fx]", (e as Error).message); }
  finally { manualFxRunning = false; }
}, 10 * 60_000);
// Yayındaki ürün bildirimleri: 15 dk'da bir, son kontrolden beri XML'den/yayından kaldırılan, stoğu biten/geri gelen
// satıştaki ürünler → tenant + tür başına tek özet bildirim. Filigran Redis'te; ilk tur yalnız filigranı kurar.
// 5 dk gecikmeli pencere: now() işlem başlangıcıdır, geç commit olan feed partisi aralığı kaçırmasın.
const PRODUCT_WATCH_KEY = "product-watch:last";
let productWatchRunning = false;
setInterval(async () => {
  if (productWatchRunning) return;
  productWatchRunning = true;
  try {
    const until = new Date(Date.now() - 5 * 60_000);
    const last = await connection.get(PRODUCT_WATCH_KEY);
    if (!last) { await connection.set(PRODUCT_WATCH_KEY, until.toISOString()); return; }
    const since = new Date(last);
    if (until.getTime() - since.getTime() < 14 * 60_000) return;
    const digests = buildWatchDigests(await listProductWatchEvents(since, until));
    for (const d of digests) await createNotification(d.tenantId, { title: d.title, body: d.body, level: d.level, link: d.link });
    await connection.set(PRODUCT_WATCH_KEY, until.toISOString());
    if (digests.length) console.log(`[product-watch] ${digests.length} bildirim.`);
  } catch (e) { console.error("[product-watch]", (e as Error).message); }
  finally { productWatchRunning = false; }
}, 60_000);
let siteFeedScheduling = false;
setInterval(async () => {
  if (siteFeedScheduling) return;
  siteFeedScheduling = true;
  try { await scheduleSiteFeeds(); } catch (e) { console.error("[site-feed-schedule]", (e as Error).message); }
  finally { siteFeedScheduling = false; }
}, 20_000);
let seoScheduling = false;
setInterval(async () => {
  if (seoScheduling) return;
  seoScheduling = true;
  try { await scheduleSeoPlans(); }
  catch (error) { console.error("[seo-scheduler]", (error as Error).message); }
  finally { seoScheduling = false; }
}, 60_000);
const PER_TENANT_LIMIT = Number(process.env.FEED_WORKER_PER_TENANT ?? 1);
const LOCK_TTL_MS = 1000 * 60 * 30; // 30 dk feed kilidi

const inFlightByTenant = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function acquireTenantSlot(tenantId: string): Promise<void> {
  for (;;) {
    const n = inFlightByTenant.get(tenantId) ?? 0;
    if (n < PER_TENANT_LIMIT) { inFlightByTenant.set(tenantId, n + 1); return; }
    await sleep(250);
  }
}
function releaseTenantSlot(tenantId: string): void {
  const n = (inFlightByTenant.get(tenantId) ?? 1) - 1;
  if (n <= 0) inFlightByTenant.delete(tenantId); else inFlightByTenant.set(tenantId, n);
}

async function withFeedLock<T>(feedId: string, fn: () => Promise<T>): Promise<T | null> {
  const key = `lock:feed:${feedId}`;
  const ok = await connection.set(key, "1", "PX", LOCK_TTL_MS, "NX");
  if (ok !== "OK") return null; // başka worker bu feed'i işliyor
  try { return await fn(); } finally { await connection.del(key); }
}

/** Bir feed senkronundan etkilenen aktif XML feed'lerini yeniden üretir (fiyat/stok/görsel tazelenir). */
async function regenerateExportsForFeed(tenantId: string, feedId: string): Promise<void> {
  const affected = await listExportsToRegenForFeed(tenantId, feedId);
  for (const { id } of affected) {
    try {
      const r = await generateExportXml(tenantId, id);
      if (r.ok) console.log(`[export-regen] ${id} güncellendi (${r.count} ürün)`);
      else console.error(`[export-regen] ${id} hata: ${r.error}`);
    } catch (e) { console.error("[export-regen]", id, (e as Error).message); }
  }
}

const worker = new Worker<FeedRunJob>(
  FEED_QUEUE,
  async (job) => {
    const { tenantId, feedId, trigger } = job.data;
    await acquireTenantSlot(tenantId);
    try {
      const ran = await withFeedLock(feedId, async () => {
        for await (const ev of runFeedPipeline(tenantId, feedId, trigger)) {
          if (ev.type === "error") throw new Error(ev.message);
        }
        return true;
      });
      // Kilit alınamadı = feed ŞU AN gerçekten çalışıyor (başka bir job'da). Eskiden burada throw
      // ediliyordu ama attempts:1 olduğundan yeniden DENENMİYOR, yalnız "başarısız (yeniden denenecek)"
      // gösteriyordu — yanıltıcı. Eşzamanlı tetik zararsız (feed zaten işleniyor) → sessizce atla.
      if (ran === null) { console.log(`[feed-worker] ${feedId} zaten çalışıyor — eşzamanlı tetik atlandı`); return; }
      // Rekabet Analizi açık ve "otomatik karşılaştır" ayarı açıksa yeni/değişen ürünleri birkaç dk sonra artımlı analiz et
      // (birden çok feed bitişi tek işte birleşir).
      const comp = await getCompetitionSettings(tenantId).catch(() => null);
      if (comp?.enabled && comp.autoIncremental) {
        await enqueueCompetition({ tenantId, mode: "incremental", trigger: "feed" }, 3 * 60_000).catch(() => {});
      }
      // Feed senkronu bitti → bu feed'den beslenen ürünleri içeren AKTİF XML feed'lerini yeniden üret
      // (fiyat/stok/görsel/kur tazelenir). Kural-tabanlı exportlar da kapsanır.
      // Süre sınırlı: yavaş bir export/görsel indirmesi feed job'unu (ve tenant slotunu) uzun tutmasın.
      await Promise.race([
        regenerateExportsForFeed(tenantId, feedId),
        new Promise((_, rej) => setTimeout(() => rej(new Error("export-regen süre aşımı (5 dk)")), 5 * 60_000)),
      ]).catch((e) => console.error("[export-regen]", (e as Error).message));
    } finally {
      releaseTenantSlot(tenantId);
    }
  },
  { connection, concurrency: GLOBAL_CONCURRENCY },
);

worker.on("failed", (job, err) => console.error(`[feed-worker] ${job?.data?.feedId} başarısız:`, err.message));
worker.on("completed", (job) => console.log(`[feed-worker] ${job.data.feedId} tamam`));

const scrapeWorker = new Worker<ScrapeJob>(SCRAPE_QUEUE, async (job) => {
  const { tenantId, targetId, kind } = job.data;
  try {
    if (kind === "verify") { const r = await runVerifyBatch(tenantId, targetId); console.log(`[scrape-verify] ${targetId}`, r); }
    else if (kind === "discover" || kind === "watch") { const r = await runDiscovery(tenantId, targetId, kind === "discover" ? "full" : "watch"); console.log(`[scrape-${kind}] ${targetId}`, { suggestions: r.suggestions, watch: r.watch }); }
    else { const r = await runScrapeTarget(tenantId, targetId); console.log(`[scrape] ${targetId} tamam`, r); }
  }
  catch (e) { console.error(`[scrape] ${targetId} hata`, (e as Error).message); }
}, { connection, concurrency: 2 });
scrapeWorker.on("error", (e) => console.error("[scrape-worker] error", e.message));

const blogWorker = new Worker<BlogJob>(BLOG_QUEUE, async (job) => {
  const { tenantId, planId, trigger } = job.data;
  const r = await runBlogPlan(tenantId, planId, trigger);
  if (r.skipped) console.log(`[blog] plan ${planId} atlandı (tekrar): ${r.title}`);
  else if (r.ok) console.log(`[blog] plan ${planId} → yazı ${r.wpPostId} (${r.title})`);
  else console.error(`[blog] plan ${planId} hata: ${r.error}`);
}, { connection, concurrency: 2 });
blogWorker.on("error", (e) => console.error("[blog-worker] error", e.message));

const visibilityWorker = new Worker<VisibilityJob>(VISIBILITY_QUEUE, async (job) => {
  const { tenantId, targetId, trigger } = job.data;
  try { const r = await runVisibilityTarget(tenantId, targetId, trigger); console.log(`[ai-visibility] ${targetId}`, r); }
  catch (e) { console.error(`[ai-visibility] ${targetId} hata`, (e as Error).message); }
}, { connection, concurrency: 1 });
visibilityWorker.on("error", (e) => console.error("[ai-visibility-worker] error", e.message));

const manualSyncWorker = new Worker<ManualSyncJob>(MANUAL_SYNC_QUEUE, async (job) => {
  const { tenantId, scope, channelId } = job.data;
  try { const r = await runManualSync(tenantId, scope ?? "feedless", channelId); console.log(`[manual-sync] ${tenantId} (${channelId ? `channel:${channelId}` : scope ?? "feedless"})`, r); }
  catch (e) { console.error(`[manual-sync] ${tenantId} hata`, (e as Error).message); }
}, { connection, concurrency: 1 });
manualSyncWorker.on("error", (e) => console.error("[manual-sync-worker] error", e.message));

// concurrency>1: toplu yayın işi SAATLERCE sürebilir; kanal başına dedup zaten var, bu yüzden farklı
// tenant/kanal işleri PARALEL koşsun (aksi halde tek tenant tüm kuyruğu aç bırakır — multi-tenant açlık).
const bulkPublishWorker = new Worker<BulkPublishJob>(BULK_PUBLISH_QUEUE, async (job) => {
  const { tenantId, channelId, mscIds } = job.data;
  try { const r = await runBulkPublish(job.data); console.log(`[bulk-publish] ${tenantId} channel:${channelId} (${mscIds.length})`, r); }
  catch (e) { console.error(`[bulk-publish] ${tenantId} hata`, (e as Error).message); }
// maxStalledCount:0 → worker çökerse/deploy olursa yarım kalan toplu yayın işi YENİDEN ÇALIŞMAZ (baştan
// 22k yayınlamak istemeyiz; kullanıcı bilerek yeniden başlatır). Deploy'un worker'ı yeniden yaratması bu
// sayede çalışan işi güvenle iptal eder (stalled → failed, re-run yok).
}, { connection, concurrency: Number(process.env.BULK_PUBLISH_CONCURRENCY ?? 3), maxStalledCount: 0 });
bulkPublishWorker.on("error", (e) => console.error("[bulk-publish-worker] error", e.message));

// Görsel Stüdyosu toplu standartlaştırma (sharp CPU-yoğun → tek eşzamanlı iş; hesap başına dedup kuyrukta).
const imageStudioWorker = new Worker<ImageStudioJob>(IMAGE_STUDIO_QUEUE, async (job) => {
  try { const r = await runImageStudio(job.data); console.log(`[image-studio] ${job.data.tenantId} (${job.data.mscIds.length})`, { state: r.state, images: r.images, skipped: r.skipped, failed: r.failed }); }
  catch (e) { console.error("[image-studio] failed", (e as Error).message); }
}, { connection: connection as unknown as ConnectionOptions, concurrency: 1, lockDuration: 600_000, maxStalledCount: 0 });
imageStudioWorker.on("error", (e) => console.error("[image-studio-worker] error", e.message));

// AI ürün videosu render'ı (ffmpeg + yerel ses motoru, CPU yoğun → aynı anda tek iş). Kesilirse iş "rendering"de kalır;
// yeniden kuyruğa alınınca ücretli varlıklar önbellekten gelir. Deploy öncesi kuyruk denetiminde (CLAUDE.md).
const productVideoWorker = new Worker<ProductVideoRunJob>(PRODUCT_VIDEO_QUEUE, async (job) => {
  const t0 = Date.now();
  await runProductVideo(job.data.tenantId, job.data.jobId);
  console.log(`[video] ${job.data.jobId} ${Math.round((Date.now() - t0) / 1000)} sn`);
}, { connection: connection as unknown as ConnectionOptions, concurrency: 1, lockDuration: 600_000, maxStalledCount: 0 });
productVideoWorker.on("error", (e) => console.error("[video-worker] error", e.message));

// Rekabet Analizi (tedarikçiler arası eşleştirme): tek eşzamanlı iş; tekrar-güvenli (kesilirse yeniden koşar → maxStalledCount 1).
const competitionWorker = new Worker<CompetitionJob>(COMPETITION_QUEUE, async (job) => {
  const r = await runCompetition(job.data);
  console.log(`[competition] ${job.data.tenantId} ${job.data.mode}`, { state: r.state, ...r.stats, error: r.error });
}, { connection: connection as unknown as ConnectionOptions, concurrency: 1, lockDuration: 30 * 60_000, maxStalledCount: 1 });
competitionWorker.on("error", (e) => console.error("[competition-worker] error", e.message));
// Artımlı tur sürerken istenmiş tam tarama: iş tamamlanınca (artık "active" değil) kuyruğa al.
competitionWorker.on("completed", async (job) => {
  try {
    const key = pendingFullKey(job.data.tenantId);
    const trigger = await connection.get(key);
    if (!trigger) return;
    await connection.del(key);
    if (job.data.mode !== "full") await enqueueCompetition({ tenantId: job.data.tenantId, mode: "full", trigger: trigger as CompetitionJob["trigger"] });
  } catch (e) { console.error("[competition-pending-full]", (e as Error).message); }
});
// Gece tam tur: her hesabın seçtiği İstanbul saatinde günde bir (Rekabet Analizi > Senkron ayarları). Son tarih Redis'te
// → deploy sonrası yeniden başlayan worker aynı gün tekrar tam tur başlatmaz.
setInterval(async () => {
  const { date, hour } = istanbulClock(new Date());
  try {
    for (const t of await listCompetitionTenantSettings()) {
      if (!t.settings.nightly || hour !== t.settings.nightlyHour) continue;
      const key = `competition:nightly:${t.tenantId}`;
      if ((await connection.get(key)) === date) continue;
      await connection.set(key, date, "EX", 2 * 86400);
      await enqueueCompetition({ tenantId: t.tenantId, mode: "full", trigger: "nightly" });
    }
  } catch (e) { console.error("[competition-nightly]", (e as Error).message); }
}, 5 * 60_000);

// Uyumlu ürünler yapay zeka eşleştirmesi: tek eşzamanlı iş; her kart bitince kaydeder, yalnız öneri tablolarına yazar
// → tekrar-güvenli (deploy keserse yeniden koşar, değişmeyen kartlar atlanır → maxStalledCount 1).
const compatAiWorker = new Worker<CompatAiJob>(COMPAT_AI_QUEUE, async (job) => {
  const r = await runCompatAi(job.data);
  console.log(`[compat-ai] ${job.data.tenantId} ${job.data.mode}`, { state: r.state, ...r.stats, error: r.error });
}, { connection: connection as unknown as ConnectionOptions, concurrency: 1, lockDuration: 30 * 60_000, maxStalledCount: 1 });
compatAiWorker.on("error", (e) => console.error("[compat-ai-worker] error", e.message));
// Gece: yeni/değişen cihaz kartları (aday kümesi değişenler dahil) hesabın seçtiği İstanbul saatinde, en çok 500 kart.
setInterval(async () => {
  const { date, hour } = istanbulClock(new Date());
  try {
    for (const t of await listCompatAiTenantSettings()) {
      if (!t.settings.auto || hour !== t.settings.hour) continue;
      const key = `compat-ai:nightly:${t.tenantId}`;
      if ((await connection.get(key)) === date) continue;
      await connection.set(key, date, "EX", 2 * 86400);
      await enqueueCompatAi({ tenantId: t.tenantId, mode: "scan", trigger: "nightly", limit: 500 });
    }
  } catch (e) { console.error("[compat-ai-nightly]", (e as Error).message); }
}, 5 * 60_000);

// Affiliate otomatik tazeleme (opt-in): hesabın seçtiği İstanbul saatinde günde bir, günlük sınır kadar bayat ürün yeniden
// toplanır ve yayında olduğu sitelerde güncellenir. Kuyruksuz (her ürün bağımsız; deploy'da yarıda kalırsa kalan ertesi gece).
let affRefreshRunning = false;
setInterval(async () => {
  if (affRefreshRunning) return;
  const { date, hour } = istanbulClock(new Date());
  affRefreshRunning = true;
  try {
    for (const t of await listAffiliateRefreshTenants()) {
      // hour >= seçilen saat + günlük anahtar: başka hesabın uzun turu sürerken saati geçen hesap aynı gün sonra yine çalışır.
      if (hour < t.hour) continue;
      const key = `affiliate-refresh:${t.tenantId}`;
      if ((await connection.get(key)) === date) continue;
      await connection.set(key, date, "EX", 2 * 86400);
      const r = await runAffiliateRefresh(t.tenantId, { olderThanDays: t.refreshDays, limit: t.dailyLimit, pauseMs: 1500 });
      console.log(`[affiliate-refresh] ${t.tenantId}`, r);
    }
  } catch (e) { console.error("[affiliate-refresh]", (e as Error).message); }
  finally { affRefreshRunning = false; }
}, 10 * 60_000);

// Zamanlı otomatik devralma (site > Devralma > "Otomatik devralma", opt-in): siteyi tarar, havuzda/kartlarda olmayan ürünleri
// manuel karta çevirir. Siteye YAZMAZ, kuyruksuz + tekrar-güvenli (yarıda kalırsa sonraki tur baştan tarar) → deploy'u bekletmez.
let reconcileAutoRunning = false;
setInterval(async () => {
  if (reconcileAutoRunning) return;
  reconcileAutoRunning = true;
  try {
    const now = new Date();
    const { date, hour } = istanbulClock(now);
    for (const c of await listReconcileAutoChannels()) {
      const lastDate = c.auto.lastRunAt ? istanbulClock(new Date(c.auto.lastRunAt)).date : null;
      if (!isAutoAdoptDue(c.auto, now, date, hour, lastDate)) continue;
      // Süreçler arası kilit: aynı kanal iki worker'da (ya da üst üste turda) aynı anda taranmasın.
      const lock = await connection.set(`reconcile-auto:lock:${c.id}`, "1", "EX", 2 * 3600, "NX");
      if (lock !== "OK") continue;
      try {
        const r = await runAutoAdopt(c.tenantId, c.id);
        console.log(`[reconcile-auto] ${c.id}`, r);
      } catch (e) { console.error(`[reconcile-auto] ${c.id}`, (e as Error).message); }
      finally { await connection.del(`reconcile-auto:lock:${c.id}`); }
    }
  } catch (e) { console.error("[reconcile-auto]", (e as Error).message); }
  finally { reconcileAutoRunning = false; }
}, 10 * 60_000);

// Sitede açık kalmış ürün kontrolü (günde bir, İstanbul 07:00 sonrası, site başına): panelde 'kaldırıldı' ama sitede satışta
// kalanları stok 0 yapar (yeniden okuyup DOĞRULAR), panele bağsız + tedarikçide olmayan tek kartlıları karta bağlayıp kapatır,
// kalan bağsız açık ürünleri bildirir. Site aynası (site_products) taze olan sitelerde çalışır. Kuyruksuz + tekrar-güvenli
// (yarıda kalırsa ertesi gün kalanlar yeniden listelenir) → deploy'u bekletmez. lib/siteStray/*.
let strayRunning = false;
setInterval(async () => {
  if (strayRunning) return;
  strayRunning = true;
  try {
    const { date, hour } = istanbulClock(new Date());
    for (const c of await listStrayCheckChannels()) {
      const key = `site-stray:last:${c.channelId}`;
      if (!isStrayCheckDue(await connection.get(key), date, hour)) continue;
      const lock = await connection.set(`site-stray:lock:${c.channelId}`, "1", "EX", 3600, "NX");
      if (lock !== "OK") continue;
      try {
        const r = await runStrayCheck(c.tenantId, c.channelId, c.name);
        await connection.set(key, date, "EX", 3 * 86400);
        console.log(`[site-stray] ${c.name}: kapatıldı ${r.zeroed.length + r.linkedClosed.length}, hata ${r.failed.length}, kontrol bekleyen ${r.unlinked.length}`);
      } catch (e) { console.error(`[site-stray] ${c.channelId}`, (e as Error).message); }
      finally { await connection.del(`site-stray:lock:${c.channelId}`); }
    }
  } catch (e) { console.error("[site-stray]", (e as Error).message); }
  finally { strayRunning = false; }
}, 30 * 60_000);

// Pazaryeri mağaza aynası (Trendyol/Hepsiburada tüm ürünler): 30 dk'dan eski kanallar sırayla tazelenir. Yalnız OKUR,
// pazaryerine yazmaz; kuyruksuz + tekrar-güvenli (yarıda kalan tur 15 dk sonra yeniden alınır) → deploy'u bekletmez.
let mpStoreRunning = false;
setInterval(async () => {
  if (mpStoreRunning) return;
  mpStoreRunning = true;
  try {
    for (const ch of await listDueMpStoreChannels(30 * 60_000)) {
      const r = await refreshMpStore(ch.tenantId, ch.channelId);
      if (!r.ok && !("busy" in r && r.busy)) console.warn(`[mp-store] ${ch.channelId}`, r.error);
    }
  } catch (e) { console.error("[mp-store]", (e as Error).message); }
  finally { mpStoreRunning = false; }
}, 5 * 60_000);

// SEO > Search Console: eşlenen siteler 12 saatte bir kesin veriyle tazelenir (ilk eşitleme 90 gün). Yalnız resmi API'den OKUR;
// kuyruksuz + tekrar-güvenli (pencere tek işlemde değişir, yarıda kalan tur 30 dk sonra yeniden alınır) → deploy'u bekletmez.
let gscRunning = false;
setInterval(async () => {
  if (gscRunning) return;
  gscRunning = true;
  try {
    for (const s of await listDueGscSites(12 * 3_600_000)) {
      for (let i = 0; i < 3; i++) {
        const r = await syncGscSite(s.tenantId, s.channelId, 6);
        if (!r.ok) { if (!r.busy) console.warn(`[gsc] ${s.channelId}`, r.error); break; }
        if (r.done) break;
      }
    }
    // Dizin Durumu: gösterimsiz ürün adresleri günlük kota içinde Google URL denetiminden geçer (tur başına site × 300).
    for (const s of await listDueGscInspections()) {
      for (let i = 0; i < 3; i++) {
        const r = await inspectGscSite(s.tenantId, s.channelId, { max: 100 });
        if (!r.ok) { if (!r.busy) console.warn(`[gsc-inspect] ${s.channelId}`, r.error); break; }
        if (r.inspected === 0 || r.stopped) break;
      }
    }
    // Site Sağlığı: günde bir site denetimi (robots / site haritası / örnek sayfalar / Google / içerik). Yalnız okur.
    for (const s of await listDueSiteHealth(24)) {
      const r = await runSiteHealth(s.tenantId, s.channelId);
      if (!r.ok && !r.busy) console.warn(`[site-health] ${s.channelId}`, r.error);
    }
  } catch (e) { console.error("[gsc]", (e as Error).message); }
  // SEO Otopilot: günde bir (İstanbul) site başına Toplu SEO planı kurar; üretim seo-content-runs kuyruğunda. Kuyruksuz, tekrar-güvenli.
  try {
    for (const a of await listDueSeoAutopilots(istanbulDay())) {
      const r = await runSeoAutopilot(a.tenantId, a.channelId);
      if (!r.ok) console.warn(`[seo-autopilot] ${a.channelId}`, r.error);
      else if (r.planId) console.log(`[seo-autopilot] ${a.channelId} ${r.note}`);
    }
  } catch (e) { console.error("[seo-autopilot]", (e as Error).message); }
  // Blog Otopilotu: yazı gününde (haftada N, 09:00 sonrası İstanbul) site başına BİR yazı. Kuyruksuz, kilitli; yarıda kalırsa
  // gün kapanmaz, sonraki turda yeniden dener (taslak/yazı yalnız başarıda kaydedilir) → deploy'u bekletmez.
  try {
    const today = istanbulDay();
    for (const a of await listDueBlogAutopilots(today)) {
      if (!blogAutopilotDueToday(a.postsPerWeek, today, new Date())) continue;
      const r = await runBlogAutopilot(a.tenantId, a.channelId);
      if (!r.ok) console.warn(`[blog-autopilot] ${a.channelId}`, r.error);
      else if (r.title) console.log(`[blog-autopilot] ${a.channelId} ${r.note}`);
    }
  } catch (e) { console.error("[blog-autopilot]", (e as Error).message); }
  finally { gscRunning = false; }
}, 10 * 60_000);

// Pazaryeri gönderim zamanlaması (Ayarlar > Gönderim zamanlaması): "X saatte bir" / "belirli saatlerde" kanallarda otomatik
// senkron değişikliği bekletir (pending); zamanı gelince pencere açılıp o kanalın bekleyenleri toplu gönderilir.
let mpScheduleRunning = false;
setInterval(async () => {
  if (mpScheduleRunning) return;
  mpScheduleRunning = true;
  try {
    for (const ch of await listMpScheduledChannels()) {
      const s = normalizeMpSchedule(ch.schedule);
      if (!mpScheduleDue(s, ch.lastRun)) continue;
      await setChannelSettings(ch.tenantId, ch.channelId, { mpScheduleLastRun: new Date().toISOString() });
      let sent = 0, failed = 0, total = 0;
      await withMpWindow(ch.channelId, async () => {
        for (let round = 0; round < 20; round++) {
          const ids = await listPendingMscIdsForChannel(ch.channelId, 500);
          if (!ids.length) break;
          const r = await syncManyPublished(ch.tenantId, ids, "feed-sync", undefined, ch.channelId, "mp-schedule");
          sent += r.updated; failed += r.failed; total += ids.length;
          if (ids.length < 500) break;
        }
      });
      console.log(`[mp-schedule] ${ch.channelId}: ${total} bekleyen, ${sent} gönderildi, ${failed} hata`);
    }
  } catch (e) { console.error("[mp-schedule]", (e as Error).message); }
  finally { mpScheduleRunning = false; }
}, 60_000);

// Affiliate Otopilot: vadesi gelen otomasyonlar kuyruğa alınır. Her ürün kaldığı aşamadan sürer → tekrar-güvenli (maxStalledCount 1, deploy'u bekletmez).
const autopilotWorker = new Worker<AutopilotJob>(AUTOPILOT_QUEUE, async (job) => { await runAutopilot(job.data); },
  { connection: connection as unknown as ConnectionOptions, concurrency: 2, lockDuration: 30 * 60_000, maxStalledCount: 1 });
autopilotWorker.on("error", (e) => console.error("[autopilot-worker] error", e.message));
autopilotWorker.on("failed", (job, e) => console.error("[autopilot-worker] failed", job?.data.autopilotId, e.message));
setInterval(async () => {
  try { for (const d of await listDueAutopilots()) await enqueueAutopilot({ tenantId: d.tenantId, autopilotId: d.id, trigger: "scheduled" }); }
  catch (e) { console.error("[autopilot-schedule]", (e as Error).message); }
}, 5 * 60_000);

console.log(`[feed-worker] dinliyor (concurrency=${GLOBAL_CONCURRENCY}, perTenant=${PER_TENANT_LIMIT})`);

// Restart/crash sonrası önceki worker'dan kalmış "stale" feed kilitlerini temizle. withFeedLock
// finally'de kilidi siler ama worker deploy/çökme ile finally çalışmadan giderse kilit 30 dk TTL
// boyunca takılı kalır → feed "eşzamanlı çalıştırma" hatasıyla çalışamaz. Worker YENİ başladı →
// hiçbir feed job'u çalışmıyor → tüm lock:feed:* güvenle silinir. (Tek worker instance; yatay
// ölçeklemede bu satır gözden geçirilmeli.)
(async () => {
  try {
    const stale = await connection.keys("lock:feed:*");
    if (stale.length) { await connection.del(...stale); console.log(`[feed-worker] ${stale.length} stale feed kilidi temizlendi (restart)`); }
  } catch (e) { console.error("[feed-worker] stale lock temizlik:", (e as Error).message); }
})();

// Canlılık sinyali: admin Cron paneli worker'ın ayakta olup olmadığını buradan anlar.
const beat = () => { connection.set(WORKER_HEARTBEAT_KEY, String(Date.now()), "PX", 30_000).catch(() => {}); };
beat();
setInterval(beat, 10_000);

/** cron-parser v4 (default.parseExpression) ve v5 (CronExpressionParser.parse) uyumlu. */
function nextAfter(expr: string, from: Date): Date | null {
  try {
    const anyCron = cron as unknown as { CronExpressionParser?: { parse: (e: string, o: object) => { next: () => { toDate: () => Date } } }; default?: { parseExpression: (e: string, o: object) => { next: () => { toDate: () => Date } } }; parseExpression?: (e: string, o: object) => { next: () => { toDate: () => Date } } };
    if (anyCron.CronExpressionParser) return anyCron.CronExpressionParser.parse(expr, { currentDate: from }).next().toDate();
    const p = anyCron.default ?? anyCron;
    return p.parseExpression!(expr, { currentDate: from }).next().toDate();
  } catch { return null; }
}

let lastTrashPurge = 0; // çöp kutusu purge zaman damgası (günde bir)
let lastSubMailCron = 0; // abonelik hatırlatma mailleri (6 saatte bir)
let lastOrderSyncCron = 0; // sipariş havuzu senkronu (30 dakikada bir)
let lastSiteDrain = 0; // site senkron boşaltma (5 dakikada bir)
let siteDrainRunning = false; // drain uzun sürerse üst üste binmesin
let lastMpReconcile = 0; // pazaryeri batch-durum uzlaştırma (5 dakikada bir)
let mpReconcileRunning = false; // reconcile uzun sürerse üst üste binmesin
// Zamanlayıcı: her dakika, zamanı gelen aktif-zamanlı feed'leri kuyruğa at.
let lastVerifyTick = 0;
setInterval(async () => {
  try {
    await expireExcelOffers();
    const feeds = await listScheduledFeeds();
    const now = new Date();
    for (const f of feeds) {
      if (!f.cronExpr || f.cronExpr === "manual") continue;
      const from = f.lastRunAt ?? new Date(now.getTime() - 86400000);
      const next = nextAfter(f.cronExpr, from);
      if (next && next.getTime() <= now.getTime()) {
        await enqueueFeedRun({ tenantId: f.tenantId, feedId: f.id, trigger: "scheduled" });
        // Slot işaretle: fail eden feed jobId'si serbest kalsa bile bir sonraki CRON zamanına kadar
        // yeniden kuyruğa girmez (eskiden setFeedLastRun yalnız BAŞARIDA çalışıp bozuk feed'i
        // dakikada bir tetikliyor, bildirim seli + tedarikçi bombardımanı üretiyordu).
        await setFeedLastRun(f.tenantId, f.id).catch(() => {});
      }
    }

    // Rakip ürün keşfi: yeni eklenen (hiç keşfedilmemiş) ve son keşfi 7 günden eski tüm aktif siteler otomatik (yeni ürün önerileri).
    for (const d of await claimTargetsNeedingDiscovery().catch(() => [])) await enqueueScrape({ tenantId: d.tenantId, targetId: d.id, trigger: "scheduled", kind: "discover" });
    // Rakip sitemap izleme: 30 dk'da bir lastmod (değişen takipli ürün hemen çekilir).
    for (const w of await listWatchTargets().catch(() => [])) {
      if (w.lastWatchAt && now.getTime() - w.lastWatchAt.getTime() < 30 * 60_000) continue;
      await setTargetLastWatch(w.id, now);
      await enqueueScrape({ tenantId: w.tenantId, targetId: w.id, trigger: "scheduled", kind: "watch" });
    }

    // Rakip ürün önerileri: doğrulanmayı bekleyen sayfalar 5 dk'da bir partiler hâlinde (hedef başına tekil iş, rakibe nazik hız).
    if (now.getTime() - lastVerifyTick >= 5 * 60_000) {
      lastVerifyTick = now.getTime();
      for (const v of await listTargetsNeedingVerify().catch(() => [])) await enqueueScrape({ tenantId: v.tenantId, targetId: v.targetId, trigger: "scheduled", kind: "verify" });
    }

    for (const t of await listScheduledTargets()) {
      if (!t.cron || t.cron === "manual") continue;
      const from = t.lastRunAt ?? new Date(now.getTime() - 86400000);
      const next = nextAfter(t.cron, from);
      if (next && next.getTime() <= now.getTime()) {
        await enqueueScrape({ tenantId: t.tenantId, targetId: t.id, trigger: "scheduled" });
        await setScrapeTargetLastRun(t.id, now); // slot işaretlensin → iş bitene kadar mükerrer kuyruğa girmesin
      }
    }

    for (const b of await listScheduledBlogPlans()) {
      if (!b.cron || b.cron === "manual") continue;
      const from = b.lastRunAt ?? new Date(now.getTime() - 86400000);
      const next = nextAfter(b.cron, from);
      if (next && next.getTime() <= now.getTime()) {
        await enqueueBlogGenerate({ tenantId: b.tenantId, planId: b.id, trigger: "scheduled" });
        // Enqueue anında slot işaretle → sonraki tick due görmez (eskiden lastRunAt yalnız üretim
        // BİTİNCE set ediliyor, plan tek cron slotu için birden çok kez kuyruğa girip çok yazı üretiyordu).
        await setBlogPlanRun(b.tenantId, b.id, null).catch(() => {});
      }
    }

    // AI Görünürlük: haftalık (7 gün) hedefleri kuyruğa at. lastRunAt enqueue anında set edilir → tekrar kuyruğa girmez.
    for (const t of await listScheduledVisibilityTargets()) {
      const from = t.lastRunAt ?? new Date(0);
      if (now.getTime() - from.getTime() >= 7 * 86400000) {
        await enqueueVisibility({ tenantId: t.tenantId, targetId: t.id, trigger: "scheduled" });
        await setVisibilityLastRun(t.tenantId, t.id, now);
      }
    }

    // Çöp kutusu: 30 günü geçen silinmiş ürünleri kalıcı sil (günde bir kez — tüm tenant'lar).
    if (now.getTime() - lastTrashPurge >= 86_400_000) {
      lastTrashPurge = now.getTime();
      try { const n = await purgeExpiredMscTrash(30); if (n > 0) console.log(`[trash-purge] ${n} ürün kalıcı silindi`); }
      catch (e) { console.error("[trash-purge]", (e as Error).message); }
      // Gönderim geçmişi (channel_sync_logs) budaması: 14 günden eskiyi sil (feed_runs ile aynı ufuk).
      try { const n = await purgeChannelSyncLogsOlderThan(14); if (n > 0) console.log(`[synclog-purge] ${n} gönderim kaydı silindi`); }
      catch (e) { console.error("[synclog-purge]", (e as Error).message); }
    }

    // Otomatik tedarik: ayarı açık tenant'lar için zamanlamaya (cron) göre düşük stoktan draft PO üret.
    // cron boşsa günde bir; runAutoProcurement lastRunAt'ı kendi günceller → aynı slotta tekrar çalışmaz.
    for (const t of await listTenantsWithAutoProcurement()) {
      const from = t.lastRunAt ?? new Date(now.getTime() - 86_400_000);
      const due = t.cron && t.cron !== "manual"
        ? (() => { const n = nextAfter(t.cron, from); return !!n && n.getTime() <= now.getTime(); })()
        : now.getTime() - from.getTime() >= 86_400_000;
      if (!due) continue;
      // Örtüşen tick koruması: uzun süren runAutoProcurement (draft PO + tedarikçiye e-posta) bitmeden
      // sonraki 60 sn'lik tick aynı tenant'ı ikinci kez yakalayıp ÇİFT PO + ÇİFT e-posta üretebiliyordu.
      // Çalıştırmadan ÖNCE lastRunAt'ı ilerlet → sonraki tick due görmez. (runAutoProcurement kendi de
      // günceller; bu erken damga yarış penceresini kapatır.)
      await setPurchasingAutoLastRun(t.id, now).catch(() => {});
      try {
        const r = await runAutoProcurement(t.id);
        if (r.created > 0 || r.errors.length) console.log(`[auto-procure] ${t.id}: ${r.created} PO, ${r.sent} gönderildi, ${r.errors.length} hata`);
      } catch (e) { console.error("[auto-procure]", t.id, (e as Error).message); }
    }

    // Dışa Aktar (XML): cron'lu aktif exportları zamanı gelince yeniden üret (fiyat/stok/kur tazelenir).
    for (const x of await listScheduledExportFeeds()) {
      const from = x.lastRunAt ?? new Date(now.getTime() - 86400000);
      const next = nextAfter(x.cronExpr, from);
      if (next && next.getTime() <= now.getTime()) {
        // Örtüşen tick koruması: büyük export'ta görsel aynalama dakikalarca sürer; üretimden ÖNCE lastRunAt'ı
        // ilerlet ki sonraki tick aynı export'u ikinci kez üretip görsel GC yarışına sokmasın (M7/M22).
        await setExportLastRun(x.tenantId, x.id, now).catch(() => {});
        try {
          const r = await generateExportXml(x.tenantId, x.id); // lastRunAt üretim sonunda tekrar set edilir
          if (!r.ok) console.error(`[export-xml] ${x.id} hata: ${r.error}`);
          else console.log(`[export-xml] ${x.id} üretildi (${r.count} ürün)`);
        } catch (e) { console.error("[export-xml]", x.id, (e as Error).message); }
      }
    }

    // Sipariş havuzu senkronu (30 dakikada bir): tüm aktif kanalların (SmartStore hariç) siparişlerini çek → upsert.
    if (now.getTime() - lastOrderSyncCron >= 30 * 60_000) {
      lastOrderSyncCron = now.getTime();
      try {
        const channels = await listChannelsForOrderSync();
        let total = 0;
        for (const ch of channels) {
          const r = await syncChannelOrders(ch.tenantId, { id: ch.id, type: ch.type }, 30);
          if (r.ok) total += r.count; else console.error(`[order-sync] ${ch.id} hata: ${r.error}`);
        }
        if (channels.length) console.log(`[order-sync] ${channels.length} kanal, ${total} sipariş upsert`);
      } catch (e) { console.error("[order-sync]", (e as Error).message); }
      // Kargo gecikme uyarısı: kargolanmamış pazaryeri siparişinin teslim son tarihi 6 saatten az kaldıysa / geçtiyse
      // tenant başına TEK özet bildirim. Sipariş + durum başına bir kez (Redis SET NX, 4 gün).
      try {
        const due = await listShipDeadlineOrders(SHIP_SOON_HOURS);
        const per = new Map<string, { late: string[]; soon: string[] }>();
        for (const d of due) {
          const state = new Date(d.shipBy).getTime() < Date.now() ? "late" : "soon";
          const fresh = await connection.set(`ship-deadline:${d.id}:${state}`, "1", "EX", 4 * 86_400, "NX");
          if (fresh !== "OK") continue;
          const g = per.get(d.tenantId) ?? { late: [], soon: [] };
          g[state].push(`${d.orderNumber ?? "—"}${d.channelName ? ` (${d.channelName})` : ""}`);
          per.set(d.tenantId, g);
        }
        for (const [tenantId, g] of per) {
          const parts = [g.late.length ? `${g.late.length} siparişin kargo süresi GEÇTİ` : "", g.soon.length ? `${g.soon.length} siparişin kargo süresi ${SHIP_SOON_HOURS} saat içinde doluyor` : ""].filter(Boolean);
          const list = [...g.late, ...g.soon];
          await createNotification(tenantId, {
            title: parts.join(", "), level: g.late.length ? "error" : "warning", link: "/channels/orders",
            body: `Kargoya verilmesi gereken siparişler: ${list.slice(0, 10).join(", ")}${list.length > 10 ? ` ve ${list.length - 10} sipariş daha` : ""}. Geç kargo pazaryerinde ceza ve puan kaybına yol açabilir.`,
          });
        }
        if (per.size) console.log(`[ship-deadline] ${per.size} hesaba uyarı`);
      } catch (e) { console.error("[ship-deadline]", (e as Error).message); }
    }

    // Abonelik mailleri (6 saatte bir): son 7 günde yenileme hatırlatması + süre dolunca grace uyarısı.
    if (now.getTime() - lastSubMailCron >= 6 * 3_600_000) {
      lastSubMailCron = now.getTime();
      try {
        const base = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "";
        const graceDays = await getPlatformSettings().then((s) => s.gracePeriodDays ?? 7).catch(() => 7);
        for (const s of await listSubscriptionsForMailCron()) {
          if (!s.ownerEmail) continue;
          const end = new Date(s.currentPeriodEnd);
          const remaining = Math.ceil((end.getTime() - now.getTime()) / 86_400_000);
          const endStr = end.toLocaleDateString("tr-TR");
          // Hatırlatma: dönem sonuna 1–7 gün kala, bu dönem için bir kez (yenilemede end değişir → koşul sıfırlanır).
          if (remaining > 0 && remaining <= 7 && (!s.reminderSentAt || s.reminderSentAt.getTime() < end.getTime() - 8 * 86_400_000)) {
            const r = await sendTemplateMail("renewal_reminder", s.ownerEmail, {
              ad: s.ownerName ?? s.ownerEmail, paket: s.packageName, kalanGun: remaining,
              donemSonu: endStr, yenilemeLink: `${base}/renew`,
            });
            if (r.ok) { await markSubscriptionMailSent(s.subscriptionId, "reminder"); console.log(`[sub-mail] hatırlatma → ${s.ownerEmail} (${remaining} gün)`); }
          }
          // Süre doldu: dönem geçtiyse ve bu dönem için gönderilmediyse (grace penceresi içinde).
          if (remaining <= 0 && remaining > -graceDays - 1 && (!s.expiredNoticeSentAt || s.expiredNoticeSentAt.getTime() < end.getTime())) {
            const r = await sendTemplateMail("subscription_expired", s.ownerEmail, {
              ad: s.ownerName ?? s.ownerEmail, paket: s.packageName, ekSure: graceDays, yenilemeLink: `${base}/renew`,
            });
            if (r.ok) { await markSubscriptionMailSent(s.subscriptionId, "expired"); console.log(`[sub-mail] süre doldu → ${s.ownerEmail}`); }
          }
        }
      } catch (e) { console.error("[sub-mail]", (e as Error).message); }
    }

    // Site senkron boşaltma (5 dk'da bir): "senkron bekliyor" işaretli yayınları feed'in bir sonraki
    // koşusunu BEKLEMEDEN sitelere gönderir. Feed senkronundaki site yazma turu süre sınırına takılıp
    // yarım kalsa bile bekleyenler DB'de işaretli durur; bu döngü kalanı dakikalar içinde tamamlar.
    // GARANTİ: verisi değişen ürün, bir sonraki senkron başlamadan siteye kesin yazılmış olur.
    // Başarılı yazım işareti sildiği, sahte-başarı (yaz-doğrula) silmediği için hiçbir iş kaybolmaz.
    await writeMonitorScheduler(siteDrainRunning ? null : Math.max(now.getTime(), lastSiteDrain + 5 * 60_000));
    if (!siteDrainRunning && now.getTime() - lastSiteDrain >= 5 * 60_000) {
      lastSiteDrain = now.getTime(); siteDrainRunning = true;
      await writeMonitorScheduler(null);
      (async () => {
        try {
          // Birikme varsa (toplu/geçici değişiklik: binlerce ürün) aynı tur içinde 400'erli devam et — en fazla 4 dk
          // (sonraki tur 5 dk'da). Woo'ya yine 100'lük batch'ler gider; host throttle geçerli. Eskiden 400/5 dk idi
          // (12 bin bekleyen ≈ 2,5 saat).
          const started = Date.now();
          let processed = 0, sent = 0, fail = 0, rounds = 0;
          for (;;) {
            const pending = await listPendingSitePublications(400);
            if (pending.length === 0) break;
            const byTenant = new Map<string, string[]>();
            for (const p of pending) byTenant.set(p.tenantId, [...(byTenant.get(p.tenantId) ?? []), p.mscId]);
            for (const [tid, ids] of byTenant) {
              try { const r = await syncManyPublished(tid, ids, "feed-sync", undefined, undefined, "site-drain"); sent += r.updated; fail += r.failed; }
              catch (e) { console.error("[site-drain]", tid, (e as Error).message); }
            }
            processed += pending.length; rounds++;
            if (pending.length < 400 || Date.now() - started > 4 * 60_000) break;
          }
          if (processed) console.log(`[site-drain] ${processed} bekleyen yayın işlendi (${rounds} parti, ${sent} gönderildi, ${fail} hata, ${Math.round((Date.now() - started) / 1000)} sn)`);
        } catch (e) { console.error("[site-drain]", (e as Error).message); }
        finally { siteDrainRunning = false; await writeMonitorScheduler(Math.max(Date.now(), lastSiteDrain + 5 * 60_000)); }
      })();
    }

    // Pazaryeri batch-durum uzlaştırma (5 dk): gönderilen ama sonucu doğrulanmamış Trendyol/HB/N11 batch'lerini
    // getBatchStatus ile kontrol et. FAILED batch (kabul edildi ama uygulanmadı) sessizce "senkronlandı"
    // kalmasın → last_synced sıfırlanıp yeniden gönderilir; done → izleme bırakılır. (Woo yaz-doğrula'nın
    // pazaryeri karşılığı.)
    if (!mpReconcileRunning && now.getTime() - lastMpReconcile >= 5 * 60_000) {
      lastMpReconcile = now.getTime(); mpReconcileRunning = true;
      (async () => {
        try {
          const open = await listOpenMpBatchPublications(400);
          if (open.length === 0) return;
          const byTenant = new Map<string, typeof open>();
          for (const p of open) byTenant.set(p.tenantId, [...(byTenant.get(p.tenantId) ?? []), p]);
          let conf = 0, fail = 0, pend = 0, exp = 0;
          for (const [tid, rows] of byTenant) {
            try { const r = await reconcileMarketplaceBatches(tid, rows); conf += r.confirmed; fail += r.failed; pend += r.pending; exp += r.expired; }
            catch (e) { console.error("[mp-reconcile]", tid, (e as Error).message); }
          }
          console.log(`[mp-reconcile] ${open.length} açık batch (${conf} teyit, ${fail} başarısız→yeniden, ${pend} beklemede, ${exp} yaş-sınırı)`);
        } catch (e) { console.error("[mp-reconcile]", (e as Error).message); }
        finally { mpReconcileRunning = false; }
      })();
    }

    // Manuel senkron: feed'siz (manuel + devralınan) ürünleri cron'a göre sitelere + pazaryerlerine push.
    for (const t of await listTenantsWithManualSync()) {
      const from = t.lastRunAt ?? new Date(now.getTime() - 86400000);
      const next = nextAfter(t.cron, from);
      if (next && next.getTime() <= now.getTime()) {
        await enqueueManualSync({ tenantId: t.tenantId, trigger: "scheduled" });
        await setManualSyncLastRun(t.tenantId, now);
      }
    }
  } catch (e) { console.error("[feed-scheduler]", (e as Error).message); }
}, 60_000);

// Müşteriler: sitelerdeki üye hesapları (son aktiflik + sepet) 30 dk'da bir site_customers'a (eklenti ≥0.75.0; eskide 404 → atlanır).
// Kuyruksuz, tekrar-güvenli (deploy'u bekletmez). Redis kilidi üst üste binmeyi önler.
setInterval(async () => {
  const lock = "site-customers:lock";
  if (!(await connection.set(lock, "1", "EX", 25 * 60, "NX").catch(() => null))) return;
  try {
    const { listChannelsForOrderSync } = await import("@velocity/db");
    const { syncSiteCustomers } = await import("../src/lib/customers/siteSync");
    for (const ch of (await listChannelsForOrderSync()).filter((c) => c.type === "woocommerce")) {
      const r = await syncSiteCustomers(ch.tenantId, ch.id).catch((e) => ({ ok: false, count: 0, note: (e as Error).message }));
      if (!r.ok && r.note && !r.note.startsWith("Eklenti eski")) console.warn(`[site-customers] ${ch.id}`, r.note);
    }
  } catch (e) { console.error("[site-customers]", (e as Error).message); }
  finally { await connection.del(lock).catch(() => null); }
}, 30 * 60_000);
