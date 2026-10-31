"use server";
// Ürünler > Uyumlu Ürünler > Yapay Zeka: kategori haritası (AI önerir, kullanıcı onaylar/düzenler), tarama tahmini +
// başlatma (worker compat-ai-runs), gece ayarı, canlı ilerleme. Öneriler mevcut onay kuyruğuna düşer.
import {
  listCompatCategoryMap, listCompatCategoryCounts, upsertCompatMapRow, setCompatMapStatus, deleteCompatMapRows,
  getCompatAiState, saveCompatAiSettings, getCompatAiScanHashes, getTenantLimit, countAiRequestsThisMonth, logAuditEvents,
  type CompatMapRow, type CompatMapStatus, type CompatAiSettings,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { cleanLabel, normalizeKindKey } from "@/lib/compat/ai";
import { enqueueCompatAi, readCompatAiProgress, type CompatAiProgress } from "@/lib/compat/aiQueue";
import { planCompatScan } from "@/lib/compat/aiRun";

const STATUSES = new Set<CompatMapStatus>(["suggested", "approved", "rejected"]);
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export interface CompatAiOverview {
  map: CompatMapRow[];
  categories: { path: string; count: number }[];
  settings: CompatAiSettings;
  lastRunAt: string | null;
  lastStats: Record<string, number>;
  progress: CompatAiProgress | null;
}

export async function fetchCompatAiOverview(): Promise<CompatAiOverview | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const [map, categories, st, progress] = await Promise.all([listCompatCategoryMap(tid), listCompatCategoryCounts(tid), getCompatAiState(tid), readCompatAiProgress(tid)]);
  return { map, categories, settings: st.settings, lastRunAt: st.lastRunAt, lastStats: st.lastStats, progress };
}

export async function fetchCompatAiProgress(): Promise<CompatAiProgress | null> {
  const tid = await currentTenantId();
  return tid ? readCompatAiProgress(tid) : null;
}

/** Kategori haritasını yapay zekaya çıkart (worker). Var olan satırlara/kararlara dokunulmaz. */
export async function startCompatMap(): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const r = await enqueueCompatAi({ tenantId: tid, mode: "map", trigger: "manual" });
  return r.queued ? { ok: true } : { ok: false, error: "Yapay zeka işi zaten sürüyor — bitince tekrar deneyin." };
}

/** Elle satır ekle / düzenle. Tür anahtarı başlıktan türetilmez: verilmezse sarf kategorisinin son parçasından. */
export async function saveCompatMapRow(d: { id?: string; deviceCategory: string; supplyCategory: string; kindKey?: string; label: string; reverseLabel: string; status?: CompatMapStatus }): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const dev = d.deviceCategory?.trim(), sup = d.supplyCategory?.trim();
  if (!dev || !sup) return { ok: false, error: "Cihaz ve sarf kategorisini seçin." };
  if (dev === sup) return { ok: false, error: "Cihaz ve sarf kategorisi aynı olamaz." };
  if ((d.id && !isUuid(d.id)) || (d.status && !STATUSES.has(d.status))) return { ok: false, error: "Geçersiz istek." };
  const label = cleanLabel(d.label), reverseLabel = cleanLabel(d.reverseLabel);
  if (!label || !reverseLabel) return { ok: false, error: "Kutu başlıklarını yazın." };
  const kindKey = d.kindKey?.trim() || normalizeKindKey(sup.split(",").pop() ?? sup);
  try { await upsertCompatMapRow(tid, { id: d.id, deviceCategory: dev, supplyCategory: sup, kindKey, label, reverseLabel, status: d.status }); }
  catch (e) { return { ok: false, error: (e as Error).message }; }
  return { ok: true };
}

export async function setCompatMapRowsStatus(ids: string[], status: CompatMapStatus): Promise<{ ok: boolean; error?: string; count?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!STATUSES.has(status) || ids.some((i) => !isUuid(i)) || ids.length > 2000) return { ok: false, error: "Geçersiz istek." };
  return { ok: true, count: await setCompatMapStatus(tid, ids, status) };
}

export async function removeCompatMapRows(ids: string[]): Promise<{ ok: boolean; error?: string; count?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (ids.some((i) => !isUuid(i)) || ids.length > 2000) return { ok: false, error: "Geçersiz istek." };
  return { ok: true, count: await deleteCompatMapRows(tid, ids) };
}

/** Tarama tahmini (AI çağrısı yok): cihaz sayısı, değişmeyen (atlanacak), tahmini çağrı ve kalan aylık kota. */
export async function estimateCompatScan(force = false): Promise<{ ok: boolean; error?: string; devices?: number; todo?: number; unchanged?: number; calls?: number; quotaLeft?: number | null }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const plan = await planCompatScan(tid);
  const prev = await getCompatAiScanHashes(tid, plan.tasks.map((t) => t.device.id));
  const todo = plan.tasks.filter((t) => force || prev.get(t.device.id) !== t.hash);
  const calls = todo.reduce((n, t) => n + t.kinds.filter((k) => k.candidates.length).length, 0);
  const limit = await getTenantLimit(tid, "maxAiRequestsPerMonth").catch(() => null);
  const quotaLeft = limit == null ? null : Math.max(0, limit - (await countAiRequestsThisMonth(tid).catch(() => 0)));
  return { ok: true, devices: plan.devices, todo: todo.length, unchanged: plan.tasks.length - todo.length, calls, quotaLeft };
}

export async function startCompatScan(force = false): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const r = await enqueueCompatAi({ tenantId: tid, mode: "scan", trigger: "manual", force });
  if (!r.queued) return { ok: false, error: "Yapay zeka işi zaten sürüyor — bitince tekrar deneyin." };
  const uid = await currentUserId().catch(() => null);
  await logAuditEvents(tid, [{ userId: uid, action: "msc.compat", entity: "msc", entityId: null, meta: { note: `Uyumlu ürünler: yapay zeka taraması başlatıldı${force ? " (hepsi yeniden)" : ""}` } }]).catch(() => {});
  return { ok: true };
}

export async function saveCompatAiAuto(patch: Partial<CompatAiSettings>): Promise<{ ok: boolean; error?: string; settings?: CompatAiSettings }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  return { ok: true, settings: await saveCompatAiSettings(tid, patch) };
}
