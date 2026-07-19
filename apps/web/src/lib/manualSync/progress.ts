import { connection } from "../feeds/queue";

/** Kanal "Tüm Yayınları Yeniden Gönder" işinin canlı ilerlemesi.
 *  Worker (runManualSync) Redis'e yazar; web (getForceSyncProgress) okur → site detayı canlı panel.
 *  Anahtar 1 saat TTL ile kendiliğinden temizlenir; yeni koşu üzerine yazar. */
export interface ForceSyncProgress {
  state: "queued" | "running" | "done" | "error";
  total: number;      // gönderilecek yayın sayısı
  processed: number;  // şu ana dek işlenen
  sent: number;       // başarıyla siteye gönderilen
  changed: number;    // değeri gerçekten değişen (düzeltilen)
  failed: number;     // hata alan
  startedAt: number;  // epoch ms
  finishedAt: number | null;
  current: string | null; // şu an işlenen ürün adı
}

const progKey = (tid: string, channelId: string) => `manual-sync-progress:${tid}:${channelId}`;
const TTL_MS = 60 * 60_000; // 1 saat

export async function writeForceSyncProgress(tid: string, channelId: string, p: ForceSyncProgress): Promise<void> {
  try { await connection.set(progKey(tid, channelId), JSON.stringify(p), "PX", TTL_MS); }
  catch { /* ilerleme best-effort — Redis hatası senkronu bozmasın */ }
}

export async function readForceSyncProgress(tid: string, channelId: string): Promise<ForceSyncProgress | null> {
  try {
    const raw = await connection.get(progKey(tid, channelId));
    return raw ? (JSON.parse(raw) as ForceSyncProgress) : null;
  } catch { return null; }
}
