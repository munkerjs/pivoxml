// Zamanlı OTOMATİK DEVRALMA (worker, kuyruksuz). Siteyi tarar (yalnız OKUR) → havuzda karşılığı olmayan VE hiçbir karta
// bağlı olmayan site ürünlerini manuel karta çevirip mevcut site ürününe bağlar (siteye YAZMAZ; fiyat/stok siteden korunur).
// Aynı stok kodlu kart varsa yeni kart açılmaz, ona bağlanır (adoptSiteOnlyAsManual). Havuzla eşleşen ürünler OTOMATİK
// devralınmaz (marj/eşleşme kararı kullanıcının). Yarıda kesilirse (deploy) sonraki turda baştan tarar → tekrar-güvenli.
import {
  getChannel, setChannelSettings, clearReconcileItems, adoptSiteOnlyAsManual, getReconcileAgg, createNotification,
  type ReconcileAutoSettings,
} from "@velocity/db";
import { scanReconcilePages, finalizeReconcileFor, pullAdoptedSiteContent } from "./scan";
import { normalizeMaxPerRun } from "./autoSchedule";

const RUNNING_STALE_MS = 3 * 3600_000; // panelden başlatılmış tarama bu kadar eskiyse yarıda kalmış sayılır
const MAX_PAGES = 400;                   // 40.000 ürün üst sınırı (sonsuz döngü koruması)

export type AutoAdoptResult = NonNullable<ReconcileAutoSettings["lastResult"]> & { skipped?: string };

export async function runAutoAdopt(tid: string, channelId: string): Promise<AutoAdoptResult> {
  const startedAt = new Date().toISOString();
  const ch = await getChannel(tid, channelId);
  if (!ch || ch.type !== "woocommerce") return { scanned: 0, siteOnly: 0, created: 0, linked: 0, remaining: 0, skipped: "WooCommerce sitesi değil" };
  const auto = ch.settings?.reconcileAuto ?? {};
  const rec = ch.settings?.reconcile;
  // Kullanıcı panelden tarama yapıyorsa üstüne basma (aynı satırları temizlerdik).
  if (rec?.status === "running" && rec.startedAt && Date.now() - Date.parse(rec.startedAt) < RUNNING_STALE_MS) {
    await setChannelSettings(tid, channelId, { reconcileAuto: { lastRunAt: startedAt, lastStatus: "skipped", lastError: "Panelden başlatılmış bir tarama sürüyordu." } });
    return { scanned: 0, siteOnly: 0, created: 0, linked: 0, remaining: 0, skipped: "tarama sürüyor" };
  }
  try {
    // 1) Tara (panel "Taramayı Başlat" ile aynı kod).
    await clearReconcileItems(tid, channelId);
    await setChannelSettings(tid, channelId, { reconcile: { status: "running", startedAt, fetched: 0 } });
    let page: number | null = 1; let scanned = 0; let guard = 0;
    while (page != null) {
      const r = await scanReconcilePages(tid, channelId, page);
      if (!r.ok) throw new Error(r.error ?? "Site taranamadı.");
      scanned = r.fetched; page = r.nextPage;
      if (++guard > MAX_PAGES) break;
    }
    const summary = await finalizeReconcileFor(tid, channelId);

    // 2) Kartı olmayanları manuel karta çevir (parti parti, tur başına en çok maxPerRun yeni kart).
    const cap = normalizeMaxPerRun(auto.maxPerRun);
    let created = 0, linked = 0, remaining = summary.siteOnly ?? 0;
    while (created < cap && remaining > 0) {
      const r = await adoptSiteOnlyAsManual(tid, channelId, { all: true, limit: Math.min(200, cap - created) });
      created += r.created; linked += r.linked; remaining = r.remaining;
      try { await pullAdoptedSiteContent(tid, channelId, r.adopted); } catch { /* içerik çekimi opsiyonel */ }
      if (r.created + r.linked === 0) break;
    }
    const agg = await getReconcileAgg(tid, channelId);
    await setChannelSettings(tid, channelId, { reconcile: { status: "done", siteOnly: agg.siteOnly } });
    const result: AutoAdoptResult = { scanned, siteOnly: summary.siteOnly ?? 0, created, linked, remaining: agg.siteOnly };
    await setChannelSettings(tid, channelId, { reconcileAuto: { lastRunAt: startedAt, lastStatus: "ok", lastError: undefined, lastResult: result } });
    if (created + linked > 0) {
      await createNotification(tid, {
        title: `${ch.name}: ${created + linked} site ürünü manuel ürünlere aktarıldı`,
        body: `Otomatik devralma: ${created} yeni manuel kart açıldı${linked ? `, ${linked} ürün aynı stok kodlu mevcut karta bağlandı` : ""}.`
          + (agg.siteOnly > 0 ? ` ${agg.siteOnly} ürün bekliyor.` : ""),
        level: "info", link: `/channels/${channelId}?tab=reconcile`,
      });
    }
    return result;
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await setChannelSettings(tid, channelId, {
      reconcile: { status: "error", finishedAt: new Date().toISOString(), error: msg },
      reconcileAuto: { lastRunAt: startedAt, lastStatus: "error", lastError: msg },
    });
    throw e;
  }
}
