// Site detayı canlı veri önbelleği — Redis katmanı (yalnız sunucu; web + worker). Anahtar/eşleme mantığı saf
// modülde: ./siteCacheKeys. Worker da import eder (tracedFetch üzerinden) → RELATİF import.
//
// Okuma (siteCacheRead): kaynağın nesli okunur → o nesil + varyant anahtarında veri varsa döner; yoksa canlı
// çekilir ve BAŞTA okunan nesle yazılır (çekim sürerken yazma olduysa veri eski nesilde kalır, okunmaz → bayat
// veri yarışı yok). fresh=true ("Güncelle"/"Yenile"): canlı çeker, BAŞARILIYSA nesli artırıp yeni nesle yazar
// (hata olursa eski önbellek korunur, hata kullanıcıya bildirilir).
// Redis hazır değilse her şey canlıya düşer — önbellek ASLA işlevi bozmaz.
import { connection } from "../feeds/queue";
import { siteKeyOf } from "../woo/apiMetrics";
import {
  SITE_CACHE_GEN_TTL_MS, SITE_CACHE_META_TTL_MS, SITE_RESOURCE_TTL_MS, fnv1a, resourcesForWrite,
  siteCacheDataKey, siteCacheGenKey, siteCacheMetaKey, type SiteResource,
} from "./siteCacheKeys";

export interface SiteCacheScope { tid: string; channelId: string; storeUrl: string }
export interface SiteCacheMetaEntry { at?: number; count?: number; err?: string; errAt?: number }
export type SiteCacheResult<T> = { ok: true; value: T; fetchedAt: number; cached: boolean } | { ok: false; error: string };

const OP_TIMEOUT_MS = 800;

/** Redis hazırsa komutu (zaman aşımlı) çalıştır; değilse/hatada undefined. Bağlantı hiç açılmadıysa açmayı tetikle
 *  (lazyConnect) ama bekleme — ioredis'in çevrimdışı kuyruğu şişmesin (bu bağlantıyı BullMQ de paylaşıyor). */
async function rx<T>(fn: () => Promise<T>): Promise<T | undefined> {
  if (connection.status === "wait") { connection.connect().catch(() => {}); return undefined; }
  if (connection.status !== "ready") return undefined;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), OP_TIMEOUT_MS); });
    const out = await Promise.race([fn(), timeout]);
    if (timer) clearTimeout(timer);
    return out;
  } catch { return undefined; }
}

/** Kaynağın nesli; Redis okunamazsa null (→ önbellek tamamen atlanır: nesli bilmeden okunan veri bayat olabilir). */
async function readGen(siteKey: string, r: SiteResource): Promise<number | null> {
  const v = await rx(() => connection.get(siteCacheGenKey(siteKey, r)));
  if (v === undefined) return null;
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Bir sitenin verilen kaynaklarını geçersiz kıl (nesil++). Yeni nesil numaralarını döndürür (Redis yoksa boş). */
export async function bumpSiteCache(storeUrl: string, resources: SiteResource[]): Promise<Partial<Record<SiteResource, number>>> {
  const uniq = [...new Set(resources)];
  if (!uniq.length || !storeUrl) return {};
  const siteKey = siteKeyOf(storeUrl);
  const res = await rx(async () => {
    const p = connection.pipeline();
    for (const r of uniq) p.incr(siteCacheGenKey(siteKey, r)).pexpire(siteCacheGenKey(siteKey, r), SITE_CACHE_GEN_TTL_MS);
    return p.exec();
  });
  const out: Partial<Record<SiteResource, number>> = {};
  if (res) uniq.forEach((r, i) => { const v = res[i * 2]?.[1]; if (typeof v === "number") out[r] = v; });
  return out;
}

/** tracedFetch kancası: siteye yazan HER istekten sonra ilgili önbelleği geçersiz kılar (panel, worker, toplu yayın). */
export async function bumpSiteCacheForWrite(storeUrl: string, root: "wc" | "wp" | "vst", path: string, method: string): Promise<void> {
  const rs = resourcesForWrite(root, path, method);
  if (rs.length) await bumpSiteCache(storeUrl, rs);
}

async function writeMeta(scope: SiteCacheScope, r: SiteResource, patch: SiteCacheMetaEntry): Promise<void> {
  const key = siteCacheMetaKey(scope.tid, scope.channelId);
  await rx(async () => {
    const prevRaw = await connection.hget(key, r);
    let prev: SiteCacheMetaEntry = {};
    try { prev = prevRaw ? (JSON.parse(prevRaw) as SiteCacheMetaEntry) : {}; } catch { prev = {}; }
    const next: SiteCacheMetaEntry = patch.at ? { at: patch.at, count: patch.count } : { ...prev, ...patch };
    await connection.pipeline().hset(key, r, JSON.stringify(next)).pexpire(key, SITE_CACHE_META_TTL_MS).exec();
  });
}

/** Kanalın önbellek durumu (kaynak → son başarılı çekim / son hata). */
export async function readSiteCacheMeta(tid: string, channelId: string): Promise<Partial<Record<SiteResource, SiteCacheMetaEntry>>> {
  const raw = await rx(() => connection.hgetall(siteCacheMetaKey(tid, channelId)));
  const out: Partial<Record<SiteResource, SiteCacheMetaEntry>> = {};
  for (const [k, v] of Object.entries(raw ?? {})) { try { out[k as SiteResource] = JSON.parse(v) as SiteCacheMetaEntry; } catch { /* bozuk kayıt */ } }
  return out;
}

interface Stored<T> { v: string; at: number; value: T }

/**
 * Önbellekli okuma. `load` canlı çekimi yapar ({ok, value, count?, error}). Hatalı yanıt ÖNBELLEĞE ALINMAZ.
 * variant: sorgu varyantı metni (liste kaynaklarında "all").
 */
export async function siteCacheRead<T>(
  scope: SiteCacheScope, r: SiteResource, variant: string,
  load: () => Promise<{ ok: boolean; value?: T; count?: number; error?: string }>,
  opts: { fresh?: boolean } = {},
): Promise<SiteCacheResult<T>> {
  const siteKey = siteKeyOf(scope.storeUrl);
  const vh = fnv1a(variant);
  const gen = await readGen(siteKey, r);
  if (gen === null) {
    // Redis yok/erişilemiyor → doğrudan canlı (önbelleğe yazma yok).
    let live: { ok: boolean; value?: T; error?: string };
    try { live = await load(); } catch (e) { live = { ok: false, error: (e as Error).message }; }
    return live.ok && live.value !== undefined ? { ok: true, value: live.value, fetchedAt: Date.now(), cached: false } : { ok: false, error: live.error || "Yüklenemedi" };
  }
  if (!opts.fresh) {
    const raw = await rx(() => connection.get(siteCacheDataKey(scope.tid, scope.channelId, r, gen, vh)));
    if (raw) {
      try {
        const s = JSON.parse(raw) as Stored<T>;
        if (s.v === variant) return { ok: true, value: s.value, fetchedAt: s.at, cached: true };
      } catch { /* bozuk kayıt → canlı çek */ }
    }
  }
  let live: { ok: boolean; value?: T; count?: number; error?: string };
  try { live = await load(); } catch (e) { live = { ok: false, error: (e as Error).message }; }
  if (!live.ok || live.value === undefined) {
    const error = live.error || "Yüklenemedi";
    await writeMeta(scope, r, { err: error, errAt: Date.now() });
    return { ok: false, error };
  }
  const at = Date.now();
  // fresh: başarılı canlı çekimden SONRA nesli artır → diğer tüm varyantlar (sayfalar/aramalar) bayatlar.
  const target = opts.fresh ? ((await bumpSiteCache(scope.storeUrl, [r]))[r] ?? gen) : gen;
  const payload: Stored<T> = { v: variant, at, value: live.value };
  await rx(() => connection.set(siteCacheDataKey(scope.tid, scope.channelId, r, target, vh), JSON.stringify(payload), "PX", SITE_RESOURCE_TTL_MS[r]));
  await writeMeta(scope, r, { at, count: live.count });
  return { ok: true, value: live.value, fetchedAt: at, cached: false };
}
