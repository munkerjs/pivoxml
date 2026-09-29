export interface MonitorProduct { id: string; name: string; sku: string | null }
export interface MonitorRun {
  id: string; source: string; startedAt: number; updatedAt: number; finishedAt: number | null;
  state: "running" | "done" | "interrupted"; total: number; processed: number; sent: number; failed: number;
  current: MonitorProduct[]; phase: "preparing" | "sending" | "waiting" | "done";
}
export interface MonitorLive { observedAt: number; nextCheckAt: number | null; schedulerFresh: boolean; runs: MonitorRun[] }
export const STALE_MS = 90_000;
/** Eski canlı kayıt çalışıyor sayılmaz; bir sonraki deneme zamanı yürütme garantisi değildir. */
export function visibleRun(run: MonitorRun, now: number): MonitorRun {
  if (run.state === "running" && now - run.updatedAt > STALE_MS) return { ...run, state: "interrupted", current: [] };
  return run;
}
export function schedulerState(value: { at: number; nextCheckAt: number | null } | null, now: number) {
  const schedulerFresh = !!value && now - value.at < STALE_MS;
  return { schedulerFresh, nextCheckAt: schedulerFresh && value!.nextCheckAt != null && value!.nextCheckAt > now ? value!.nextCheckAt : null };
}
