// Site (host) başına EŞ ZAMANLILIK + HIZ sınırlayıcı. Amaç: uygulamanın (feed-sync / site-drain / manuel
// senkron / toplu yayın / order-sync) tek bir siteye AYNI ANDA çok fazla / çok hızlı REST isteği yağdırıp
// siteyi (PHP worker + MySQL) boğmasını önlemek. Yalnız GECİKTİRİR — isteğin içeriğini/sonucunu DEĞİŞTİRMEZ,
// dolayısıyla güvenli. SÜRECE-YEREL (worker ve web ayrı sınırlar; ağır yük worker'da). tune: env ile.
//
// Birincil koruma = eş zamanlılık tavanı (aynı anda en çok N in-flight istek). İkincil = başlangıçlar arası
// min boşluk (rate cap). Worker-güvenli: yalnız saf JS + process.env (import yok).

const MAX = Math.max(1, Number(process.env.WOO_HOST_MAX_CONCURRENCY ?? 4));
const MIN_GAP_MS = Math.max(0, Number(process.env.WOO_HOST_MIN_INTERVAL_MS ?? 25));

interface HostState { active: number; nextStart: number; waiters: Array<() => void> }
const hosts = new Map<string, HostState>();

function stateFor(host: string): HostState {
  let s = hosts.get(host);
  if (!s) { s = { active: 0, nextStart: 0, waiters: [] }; hosts.set(host, s); }
  return s;
}

/** storeUrl/URL → host (throttle anahtarı). Çözümlenemezse ham dize. */
export function hostOf(urlOrStore: string): string {
  try { return new URL(urlOrStore).host; } catch { return urlOrStore || "?"; }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * fn'i host'un eş zamanlılık + hız sınırları içinde çalıştırır. Slot boşalınca ve min boşluk geçince başlar.
 * Sınır aşımı yalnızca BEKLETİR (sıraya alır); fn tam olarak bir kez, sırayla çalışır.
 */
export async function withHostThrottle<T>(host: string, fn: () => Promise<T>): Promise<T> {
  const s = stateFor(host);
  // 1) Eş zamanlılık slotu al. SLOT-DEVRİ semantiği: boşsa hemen al (active++), doluysa sıraya gir; slot
  //    serbest kalınca releaser onu doğrudan bekleyene DEVREDER (active'i düşürmeden) → serbest-bırak ile
  //    uyanış arasındaki mikrotask boşluğunda yeni bir çağrı araya girip MAX'ı aşamaz.
  if (s.active < MAX) s.active++;
  else await new Promise<void>((resolve) => s.waiters.push(resolve));
  // 2) Hız sınırı: her başlangıca artan bir zaman dilimi ata (eş zamanlı çağrılar bile ≥ MIN_GAP aralıklı başlar).
  if (MIN_GAP_MS > 0) {
    const startAt = Math.max(Date.now(), s.nextStart);
    s.nextStart = startAt + MIN_GAP_MS;
    const wait = startAt - Date.now();
    if (wait > 0) await sleep(wait);
  }
  try {
    return await fn();
  } finally {
    const next = s.waiters.shift();
    if (next) next(); // slotu bekleyene DEVRET — active sabit kalır (devir sırasında düşmez)
    else { s.active--; if (s.active === 0 && Date.now() > s.nextStart + 60_000) hosts.delete(host); } // boşalınca serbest bırak; uzun boştaysa temizle
  }
}
