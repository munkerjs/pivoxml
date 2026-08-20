import { connection } from "../feeds/queue";

/** Arka-plan toplu yayının canlı ilerlemesi. Worker (runBulkPublish) yazar; web (readBulkPublishProgress)
 *  okur → Toplu Yayınlama'daki ilerleme paneli. Kanal başına tek anahtar; 1 saat TTL ile temizlenir. */
export interface BulkPublishProgress {
  state: "queued" | "running" | "done" | "error" | "canceled";
  phase?: "prep" | "publishing"; // prep = kategori/marka açma, publishing = ürün yayını
  prepDone?: number;             // hazırlıkta açılan terim (kategori+marka)
  prepTotal?: number;            // hazırlıkta açılacak toplam terim
  total: number;      // yayınlanacak ürün
  processed: number;  // işlenen
  published: number;  // başarıyla açılan
  failed: number;     // hata alan
  createdCats: number;
  createdBrands: number;
  startedAt: number;  // epoch ms
  finishedAt: number | null;
  current: string | null;                 // şu an işlenen ürün id
  failures: { id: string; reason: string }[]; // ilk N hata örneği (panelde göster)
  error?: string;     // döngü öncesi ölümcül hata
}

const progKey = (tid: string, channelId: string) => `bulk-publish-progress:${tid}:${channelId}`;
const cancelKey = (tid: string, channelId: string) => `bulk-publish-cancel:${tid}:${channelId}`;
const TTL_MS = 60 * 60_000; // 1 saat
const MAX_FAILURE_SAMPLES = 50; // Redis değeri şişmesin: yalnız ilk N hatayı sakla

export async function writeBulkPublishProgress(tid: string, channelId: string, p: BulkPublishProgress): Promise<void> {
  try {
    const capped: BulkPublishProgress = { ...p, failures: p.failures.slice(0, MAX_FAILURE_SAMPLES) };
    await connection.set(progKey(tid, channelId), JSON.stringify(capped), "PX", TTL_MS);
  } catch { /* ilerleme best-effort — Redis hatası yayını bozmasın */ }
}

export async function readBulkPublishProgress(tid: string, channelId: string): Promise<BulkPublishProgress | null> {
  try {
    const raw = await connection.get(progKey(tid, channelId));
    return raw ? (JSON.parse(raw) as BulkPublishProgress) : null;
  } catch { return null; }
}

/** İptal bayrağı — UI "İptal et" set eder; runBulkPublish döngülerde okuyup güvenle durur. 2 saat TTL. */
export async function setBulkPublishCancel(tid: string, channelId: string): Promise<void> {
  try { await connection.set(cancelKey(tid, channelId), "1", "PX", 2 * 60 * 60_000); } catch { /* best-effort */ }
}
export async function isBulkPublishCanceled(tid: string, channelId: string): Promise<boolean> {
  try { return (await connection.get(cancelKey(tid, channelId))) === "1"; } catch { return false; }
}
export async function clearBulkPublishCancel(tid: string, channelId: string): Promise<void> {
  try { await connection.del(cancelKey(tid, channelId)); } catch { /* best-effort */ }
}
