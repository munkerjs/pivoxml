"use server";
import { getChannel, getSyncMonitorOverview, listSyncMonitorProducts, getSyncMonitorProductHistory, type SyncMonitorQuery, type SyncMonitorFilter } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import { readMonitorLive, readQueuedMonitor, readMonitorRunDetails } from "@/lib/syncMonitor/telemetry";

async function authorize(channelId: string) {
  const tid = await currentTenantId();
  if (!tid || await requireModule("msc")) throw new Error("Bu sayfaya erişim yetkiniz yok.");
  if (!/^[0-9a-f-]{36}$/i.test(channelId)) throw new Error("Geçersiz site.");
  const channel = await getChannel(tid, channelId);
  if (!channel || !["woocommerce", "smartstore"].includes(channel.type)) throw new Error("Site bulunamadı.");
  return tid;
}
export async function getMonitorOverview(channelId: string) {
  const tid = await authorize(channelId);
  const [overview, live, queued] = await Promise.all([
    getSyncMonitorOverview(tid, channelId), readMonitorLive(tid, channelId), readQueuedMonitor(tid, channelId),
  ]);
  // Eski manuel sayaç completed=total varsaydığı için yalnız kuyruktaki işi göster;
  // çalışan/tamamlanan işler yeni, gerçek sonuç sayaçlarından izlenir.
  const manual = queued && !live?.runs.some(run => run.source === "manual" && run.startedAt >= queued.startedAt) ? queued : null;
  return { overview, live, manual, observedAt: Date.now() };
}
export async function fetchMonitorProducts(channelId: string, query: SyncMonitorQuery, filters: SyncMonitorFilter = {}) {
  const tid = await authorize(channelId);
  return listSyncMonitorProducts(tid, channelId, query, filters);
}
export async function fetchMonitorHistory(channelId: string, publicationId: string) {
  const tid = await authorize(channelId);
  return getSyncMonitorProductHistory(tid, channelId, publicationId);
}

export async function fetchMonitorRunDetails(channelId: string, runId: string, pageIndex: number, pageSize: number, filters: { search?: string; state?: string } = {}) {
  const tid = await authorize(channelId);
  return readMonitorRunDetails(tid, channelId, runId, pageIndex, pageSize, filters);
}
