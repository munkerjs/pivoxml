// Mağaza aynası yenileme ilerlemesi (Yenile penceresindeki çubuk). Redis'te 20 dk (web + worker ortak) + süreç içi yedek.
// Redis yoksa/yavaşsa sessizce süreç içi kayda düşer. DİKKAT: worker da import eder → yalnız relative import.
import { connection } from "../feeds/queue";

export type MpStorePhase = "products" | "buybox" | "done" | "error";
export interface MpStoreProgress { phase: MpStorePhase; done: number; total: number | null; at: number; error?: string }

const TTL_S = 20 * 60;
const key = (channelId: string) => `mp-store:progress:${channelId}`;
const local = new Map<string, MpStoreProgress>();

async function rx<T>(fn: () => Promise<T>): Promise<T | undefined> {
  if (connection.status === "wait") { connection.connect().catch(() => {}); return undefined; }
  if (connection.status !== "ready") return undefined;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), 800); });
    const out = await Promise.race([fn(), timeout]);
    if (timer) clearTimeout(timer);
    return out;
  } catch { return undefined; }
}

export async function setMpStoreProgress(channelId: string, p: Omit<MpStoreProgress, "at">): Promise<void> {
  const v: MpStoreProgress = { ...p, at: Date.now() };
  local.set(channelId, v);
  await rx(() => connection.set(key(channelId), JSON.stringify(v), "EX", TTL_S));
}

export async function getMpStoreProgress(channelId: string): Promise<MpStoreProgress | null> {
  const raw = await rx(() => connection.get(key(channelId)));
  if (typeof raw === "string") { try { return JSON.parse(raw) as MpStoreProgress; } catch { /* yedeğe düş */ } }
  const l = local.get(channelId);
  return l && Date.now() - l.at < TTL_S * 1000 ? l : null;
}
