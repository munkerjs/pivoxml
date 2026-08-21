// WooCommerce/WP REST API çağrı TELEMETRİSİ — site (origin) başına. wooRequest/wpV2Request/vstRequest her
// çağrıyı buraya FIRE-AND-FORGET yazar; Site detayı > "REST API" sekmesi bunu canlı okur. HEM web HEM worker
// yazar (aynı Redis anahtarı). Best-effort: telemetri kaydı gerçek isteği ASLA yavaşlatmaz/bozmaz (void + try).
import { connection } from "../feeds/queue";

const RETAIN_MS = 5 * 60_000; // son 5 dk detay tut
const KEY = (site: string) => `woo-api-metrics:${site}`;

/** storeUrl → normalize SİTE anahtarı: protokol+host+PATH (alt-dizin/multisite kurulumları AYRI ölçülsün;
 *  origin-only anahtar host.com/eu ile host.com/us'u birleştirirdi). Yazma ve okuma tarafı aynı kanalın aynı
 *  storeUrl'ünden ürettiği için birebir eşleşir. */
export function siteKeyOf(storeUrl: string): string {
  try { const u = new URL(storeUrl); return (u.origin + u.pathname).replace(/\/+$/, ""); }
  catch { return (storeUrl || "").replace(/\/+$/, ""); }
}

/** REST kökü + path → kaba endpoint grubu. "/products/123?x=1" → "wc:products", "/media" (wp) → "wp:media". */
export function endpointGroup(path: string, root: "wc" | "wp" | "vst"): string {
  const p = (path.split("?")[0] || "").replace(/^\/+/, "");
  const segs = p.split("/").filter(Boolean);
  const kept: string[] = [];
  for (const s of segs) { if (/^\d+$/.test(s)) break; kept.push(s); if (kept.length >= 2) break; }
  return `${root}:${kept.join("/") || "(kök)"}`;
}

interface CallRec { t: number; m: string; ep: string; s: number; ms: number; ok: boolean; pid?: number }

/** Bir REST çağrısını kaydet — çağıran AWAIT ETMEZ (void). t = bitiş epoch ms, ms = süre. pid = varsa
 *  güncellenen Woo ürün id'si (/products/<id>) → panel ad+SKU çözer. */
export async function recordWooCall(storeUrl: string, method: string, ep: string, status: number, ms: number, ok: boolean, pid?: number): Promise<void> {
  try {
    // Redis HAZIR değilse (kapalı/yeniden bağlanıyor) hiç yazma → ioredis offline kuyruğu şişmesin (bu bağlantıyı
    // BullMQ de paylaşıyor; kesintide her Woo çağrısı komut biriktirmesin). Telemetri kaybı kabul (best-effort).
    if (connection.status !== "ready") return;
    const now = Date.now();
    const rec: CallRec = { t: now, m: method, ep, s: status, ms, ok, ...(pid ? { pid } : {}) };
    const member = `${now}-${Math.random().toString(36).slice(2, 8)}|${JSON.stringify(rec)}`;
    const k = KEY(siteKeyOf(storeUrl));
    // zadd + ESKİYİ AT (YAZMA tarafında da) + TTL → panel hiç açılmasa bile set 5 dk penceresinde sabit kalır
    // (uzun toplu yayında yüz binlerce kayıt birikip Redis'i şişirmesin).
    await connection.pipeline().zadd(k, now, member).zremrangebyscore(k, 0, now - RETAIN_MS).pexpire(k, RETAIN_MS + 60_000).exec();
  } catch { /* telemetri best-effort — asla fırlatma */ }
}

export interface WooApiWindow { calls: number; errors: number; serverErrors: number; clientErrors: number; avgMs: number; p95Ms: number; maxMs: number }
export interface WooApiEndpointStat { ep: string; calls: number; errors: number; avgMs: number; maxMs: number }
export interface WooApiMetrics {
  origin: string;
  now: number;
  last10s: WooApiWindow;
  last60s: WooApiWindow;
  last5m: WooApiWindow;
  peakConcurrency60s: number;   // son 60 sn'de EŞ ZAMANLI isteklerin tepe değeri (siteye baskı)
  callsPerMin: number;          // son 60 sn hız
  endpoints: WooApiEndpointStat[]; // son 5 dk endpoint kırılımı (çoktan aza)
  recent: CallRec[];            // son ~40 çağrı (yeni→eski)
  labels?: Record<number, { name: string; sku: string | null }>; // woo ürün id → ad/SKU (server action doldurur)
  retainMs: number;
}

function windowStats(recs: CallRec[]): WooApiWindow {
  if (!recs.length) return { calls: 0, errors: 0, serverErrors: 0, clientErrors: 0, avgMs: 0, p95Ms: 0, maxMs: 0 };
  const ms = recs.map((r) => r.ms).sort((a, b) => a - b);
  const sum = ms.reduce((a, b) => a + b, 0);
  const p95 = ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))];
  // Sunucu tarafı (ağ/timeout=0 veya 5xx) = SİTE yükü işareti; 4xx = kimlik/bulunamadı (site yükü DEĞİL).
  const serverErrors = recs.filter((r) => r.s === 0 || r.s >= 500).length;
  const clientErrors = recs.filter((r) => r.s >= 400 && r.s < 500).length;
  return { calls: recs.length, errors: recs.filter((r) => !r.ok).length, serverErrors, clientErrors, avgMs: Math.round(sum / ms.length), p95Ms: p95, maxMs: ms[ms.length - 1] };
}

/** Eş zamanlılık tepesi: her çağrının [t-ms, t] aralığından süpürme-çizgisiyle en çok üst üste binme.
 *  ms=0 (anlık başarısız) çağrıları da say: aralık en az 1 ms genişlikte kabul edilir (nokta-aralık 0'a çökmesin). */
function peakConcurrency(recs: CallRec[]): number {
  const ev: { at: number; d: number }[] = [];
  for (const r of recs) { ev.push({ at: r.t - Math.max(1, r.ms), d: 1 }, { at: r.t, d: -1 }); }
  ev.sort((a, b) => a.at - b.at || a.d - b.d);
  let cur = 0, peak = 0;
  for (const e of ev) { cur += e.d; if (cur > peak) peak = cur; }
  return peak;
}

/** Site (origin) için canlı REST API telemetrisi. Redis yoksa/boşsa sıfırlı yapı döner (asla null). */
export async function getWooApiMetrics(storeUrl: string): Promise<WooApiMetrics> {
  const site = siteKeyOf(storeUrl);
  const now = Date.now();
  const k = KEY(site);
  let recs: CallRec[] = [];
  try {
    await connection.zremrangebyscore(k, 0, now - RETAIN_MS); // eskiyi temizle (okuma tarafında)
    const raw = await connection.zrangebyscore(k, now - RETAIN_MS, now);
    recs = raw
      .map((m) => { try { return JSON.parse(m.slice(m.indexOf("|") + 1)) as CallRec; } catch { return null; } })
      .filter((x): x is CallRec => !!x);
  } catch { /* Redis erişilemezse boş */ }
  const in10 = recs.filter((r) => r.t >= now - 10_000);
  const in60 = recs.filter((r) => r.t >= now - 60_000);
  const byEp = new Map<string, CallRec[]>();
  for (const r of recs) { const a = byEp.get(r.ep) ?? []; a.push(r); byEp.set(r.ep, a); }
  const endpoints: WooApiEndpointStat[] = [...byEp.entries()]
    .map(([ep, rs]) => ({ ep, calls: rs.length, errors: rs.filter((r) => !r.ok).length, avgMs: Math.round(rs.reduce((a, b) => a + b.ms, 0) / rs.length), maxMs: rs.reduce((mx, r) => (r.ms > mx ? r.ms : mx), 0) }))
    .sort((a, b) => b.calls - a.calls).slice(0, 12);
  const recent = [...recs].sort((a, b) => b.t - a.t).slice(0, 40);
  return {
    origin: site, now,
    last10s: windowStats(in10), last60s: windowStats(in60), last5m: windowStats(recs),
    peakConcurrency60s: peakConcurrency(in60), callsPerMin: in60.length,
    endpoints, recent, retainMs: RETAIN_MS,
  };
}
