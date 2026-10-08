"use server";
import {
  getDesiSettings, saveDesiSettings, listChannelsPage, listShippingCarriers, listDesiRowsPage, listDesiRowIds, listDesiRowsByIds,
  desiSummary, upsertDesiEstimates, addExtraShipping, writeDesiDimsToCards, getPublication, getMasterStockCard, logAuditEvents,
  type DesiAnalysisSettings, type DesiGridRow, type DesiStatus, type DesiSummary,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import type { DataGridQuery } from "@/components/Common/DataGrid";
import { enqueueDesiAnalysis, readDesiProgress, type DesiProgress } from "@/lib/desiAnalysis/queue";
import { computeDesiRows, resolveDesiContext } from "@/lib/desiAnalysis/run";
import { extraShippingNeeded } from "@/lib/desiAnalysis/calc";
import { DEFAULT_BULKY_KEYWORDS } from "@/lib/desiAnalysis/estimate";

async function tid(): Promise<string> {
  const t = await currentTenantId();
  if (!t) throw new Error("Oturum yok.");
  return t;
}

export interface DesiPageData {
  settings: Required<Pick<DesiAnalysisSettings, "threshold" | "customerFee" | "lowProfit" | "useAi">> & { channelId: string | null; carrierId: string | null; bulkyKeywords: string[] };
  channels: { id: string; name: string; threshold: number | null }[];
  carriers: { id: string; name: string; tiers: number }[];
}
export async function getDesiPageData(): Promise<DesiPageData> {
  const t = await tid();
  const [s, ch, carriers] = await Promise.all([getDesiSettings(t), listChannelsPage(t, { pageIndex: 0, pageSize: 100, kind: "site" }), listShippingCarriers(t)]);
  const channels = ch.rows.filter((c) => c.type === "woocommerce" && c.status)
    .map((c) => ({ id: c.id, name: c.name, threshold: Number(c.settings?.freeShipping?.threshold ?? 0) || null }));
  const active = carriers.filter((c) => c.active);
  const channelId = s.channelId && channels.some((c) => c.id === s.channelId) ? s.channelId : channels[0]?.id ?? null;
  const carrierId = s.carrierId && active.some((c) => c.id === s.carrierId) ? s.carrierId
    : (active.find((c) => /hepsi/i.test(c.name)) ?? active[0])?.id ?? null;
  const siteThreshold = channels.find((c) => c.id === channelId)?.threshold;
  return {
    settings: { channelId, carrierId, threshold: s.threshold ?? siteThreshold ?? 2000, customerFee: s.customerFee ?? 115, lowProfit: s.lowProfit ?? 50,
      useAi: s.useAi ?? true, bulkyKeywords: s.bulkyKeywords?.length ? s.bulkyKeywords : DEFAULT_BULKY_KEYWORDS },
    channels, carriers: active.map((c) => ({ id: c.id, name: c.name, tiers: c.tiers.length })),
  };
}

export async function saveDesiSettingsAction(input: DesiAnalysisSettings): Promise<{ ok: boolean; error?: string }> {
  const t = await tid();
  const n = (v: unknown, min: number, max: number, def: number) => { const x = Number(v); return Number.isFinite(x) && x >= min && x <= max ? x : def; };
  const keywords = (input.bulkyKeywords ?? []).map((k) => String(k).trim()).filter((k) => k.length >= 2 && k.length <= 60).slice(0, 200);
  await saveDesiSettings(t, {
    channelId: input.channelId || null, carrierId: input.carrierId || null,
    threshold: n(input.threshold, 0, 1_000_000, 2000), customerFee: n(input.customerFee, 0, 100_000, 115), lowProfit: n(input.lowProfit, -100_000, 100_000, 50),
    useAi: input.useAi !== false, bulkyKeywords: keywords.length ? keywords : undefined,
  });
  return { ok: true };
}

export async function startDesiAnalysisAction(useAi: boolean): Promise<{ ok: boolean; error?: string }> {
  const t = await tid();
  const ctx = await resolveDesiContext(t);
  if ("error" in ctx) return { ok: false, error: ctx.error };
  return enqueueDesiAnalysis(t, useAi);
}
export async function getDesiStatusAction(channelId: string | null): Promise<{ progress: DesiProgress | null; summary: DesiSummary | null }> {
  const t = await tid();
  return { progress: await readDesiProgress(t), summary: channelId ? await desiSummary(t, channelId) : null };
}

export interface DesiFilter { status?: DesiStatus; source?: string }
export async function fetchDesiGrid(channelId: string, q: DataGridQuery, f: DesiFilter): Promise<{ rows: DesiGridRow[]; total: number }> {
  const t = await tid();
  return listDesiRowsPage(t, channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0], status: f.status, source: f.source });
}
export async function listDesiIdsAction(channelId: string, search: string, f: DesiFilter): Promise<string[]> {
  return listDesiRowIds(await tid(), channelId, { search: search || undefined, status: f.status, source: f.source });
}

/** Elle ölçü düzeltmesi: tahmini "manual" olarak kaydeder (AI üzerine yazamaz) + satırı yeniden hesaplar. */
export async function saveManualDims(channelId: string, mscId: string, d: { en: number; boy: number; yukseklik: number; weight: number | null }): Promise<{ ok: boolean; error?: string }> {
  const t = await tid();
  const ok = (v: number) => Number.isFinite(v) && v > 0 && v <= 400;
  if (![d.en, d.boy, d.yukseklik].every(ok)) return { ok: false, error: "En/boy/yükseklik 0–400 cm arasında olmalı." };
  if (d.weight != null && !(Number.isFinite(d.weight) && d.weight > 0 && d.weight <= 2000)) return { ok: false, error: "Ağırlık 0–2000 kg arasında olmalı." };
  const ctx = await resolveDesiContext(t);
  if ("error" in ctx) return { ok: false, error: ctx.error };
  if (ctx.channelId !== channelId) return { ok: false, error: "Seçili site değişmiş; sayfayı yenileyin." };
  await upsertDesiEstimates(t, [{ mscId, en: d.en, boy: d.boy, yukseklik: d.yukseklik, weight: d.weight, source: "manual", confidence: 1, basisHash: null }]);
  const [msc, pub] = await Promise.all([getMasterStockCard(t, mscId), getPublication(t, mscId, channelId)]);
  if (msc) await computeDesiRows(t, ctx, [{ msc, lastSyncedPrice: pub?.lastSyncedPrice ?? null }]);
  return { ok: true };
}

/** "Kargo farkını fiyata ekle": net kârı hedefe çıkaracak tutarı kartın Ek Kargo Ücreti'ne ekler (KDV hariç). */
export async function applyExtraShippingAction(channelId: string, mscIds: string[]): Promise<{ ok: boolean; updated?: number; skipped?: number; total?: number; error?: string }> {
  const t = await tid();
  const ctx = await resolveDesiContext(t);
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const rows = await listDesiRowsByIds(t, channelId, mscIds);
  const items = rows.map((r) => ({
    mscId: r.mscId, name: r.name,
    add: extraShippingNeeded({ netProfit: r.netProfit == null ? null : Number(r.netProfit), salePrice: r.salePrice == null ? null : Number(r.salePrice), saleExVat: r.saleExVat == null ? null : Number(r.saleExVat) }, Number(r.vatRate ?? 0), ctx.settings),
  })).filter((i) => i.add > 0);
  const updated = await addExtraShipping(t, items);
  try {
    const uid = await currentUserId();
    await logAuditEvents(t, items.map((i) => ({ userId: uid, action: "msc.update", entity: "msc", entityId: i.mscId,
      meta: { name: i.name, changes: [{ field: "extraShipping", label: "Ek Kargo Ücreti", from: null, to: `+${i.add.toFixed(2)} ₺` }], note: "Desi Analizi: kargo farkı fiyata eklendi", bulk: true } })));
  } catch { /* audit hatası işlemi bozmasın */ }
  return { ok: true, updated, skipped: rows.length - items.length, total: items.reduce((s, i) => s + i.add, 0) };
}

/** Tahmini (AI/elle) ölçüleri karta yazar. Kart ölçüsü zaten varsa ya da ölçü yalnız ağırlıksa atlanır. */
export async function writeDimsToCardsAction(channelId: string, mscIds: string[]): Promise<{ ok: boolean; updated?: number; skipped?: number }> {
  const t = await tid();
  const rows = await listDesiRowsByIds(t, channelId, mscIds);
  const items = rows.filter((r) => (r.desiSource === "ai" || r.desiSource === "manual") && r.en && r.boy && r.yukseklik)
    .map((r) => ({ mscId: r.mscId, en: Number(r.en), boy: Number(r.boy), yukseklik: Number(r.yukseklik), weight: r.weight == null ? null : Number(r.weight) }));
  const updated = await writeDesiDimsToCards(t, items);
  return { ok: true, updated, skipped: rows.length - items.length };
}
