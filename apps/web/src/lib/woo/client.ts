import type { ChannelCredentials } from "@velocity/db";
import { safeFetch } from "../safeFetch";
import { recordWooCall, endpointGroup } from "./apiMetrics";
import { withHostThrottle, hostOf } from "./hostThrottle";
import { bumpSiteCacheForWrite } from "../channels/siteCache";

/** safeFetch'i sar: (1) site başına EŞ ZAMANLILIK/HIZ throttle'ı içinde çalıştır — uygulama tek siteyi boğmasın;
 *  (2) süre + durum ölçüp REST telemetrisine (Redis) fire-and-forget yaz. Throttle yalnız geciktirir, isteği
 *  değiştirmez; telemetri süresi throttle beklemesini HARİÇ tutar (gerçek istek süresi). root = REST kökü. */
async function tracedFetch(storeUrl: string, root: "wc" | "wp" | "vst", url: string, init: RequestInit | undefined, path: string): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  // /products/<id> ise güncellenen ürün id'sini yakala → panel ad+SKU gösterir ("hangi ürün güncelleniyor").
  const pidM = path.match(/\/products\/(\d+)/);
  const pid = pidM ? Number(pidM[1]) : undefined;
  const ep = endpointGroup(path, root);
  const write = method !== "GET" && method !== "HEAD";
  try {
    return await withHostThrottle(hostOf(storeUrl), async () => {
      const start = Date.now();
      try {
        const res = await safeFetch(url, init);
        void recordWooCall(storeUrl, method, ep, res.status, Date.now() - start, res.ok, pid);
        return res;
      } catch (e) {
        void recordWooCall(storeUrl, method, ep, 0, Date.now() - start, false, pid);
        throw e;
      }
    });
  } finally {
    // Siteye YAZAN her istekten sonra (başarısız/zaman aşımı da — kısmen uygulanmış olabilir) site detayı önbelleğinde
    // ilgili listeyi geçersiz kıl (ör. /products/categories POST → kategoriler). Beklenir (≤800 ms, Redis yoksa anında)
    // ki ardından gelen okuma bayat veri görmesin; hata asla fırlatılmaz.
    if (write) await bumpSiteCacheForWrite(storeUrl, root, path, method).catch(() => {});
  }
}

/** WooCommerce REST kök: <mağaza>/wp-json/wc/v3 */
function apiBase(storeUrl: string): string {
  return storeUrl.replace(/\/+$/, "") + "/wp-json/wc/v3";
}

/** REST API: ck:cs · Application Password: kullanıcı:app-parola — her ikisi de HTTP Basic. */
function authHeader(cred: ChannelCredentials): string {
  const [u, p] = cred.authMethod === "rest_api"
    ? [cred.consumerKey ?? "", cred.consumerSecret ?? ""]
    : [cred.username ?? "", cred.appPassword ?? ""];
  return "Basic " + Buffer.from(`${u}:${p}`).toString("base64");
}

export async function wooRequest(cred: ChannelCredentials, path: string, init?: RequestInit): Promise<Response> {
  return tracedFetch(cred.storeUrl, "wc", apiBase(cred.storeUrl) + path, {
    ...init,
    headers: { Authorization: authHeader(cred), "Content-Type": "application/json", ...(init?.headers ?? {}) },
  }, path);
}

/** WordPress core REST (wp/v2) — medya silme vb. NOT: yalnız Application Password ile güvenilir çalışır. */
export async function wpV2Request(cred: ChannelCredentials, path: string, init?: RequestInit): Promise<Response> {
  const base = cred.storeUrl.replace(/\/+$/, "") + "/wp-json/wp/v2";
  return tracedFetch(cred.storeUrl, "wp", base + path, {
    ...init,
    headers: { Authorization: authHeader(cred), "Content-Type": "application/json", ...(init?.headers ?? {}) },
  }, path);
}

// Tarayıcı gibi görün: birçok tedarikçi görsel sunucusu WP'nin varsayılan UA'sına / referer'sız isteğe
// 403 (hotlink koruması) döner → Woo görseli indiremeyip ürün yayınını komple düşürüyordu.
const IMG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/**
 * Tedarikçi görsellerini BİZ indirip (tarayıcı UA + Referer ile hotlink 403'ünü aşarak) WordPress medyaya
 * yükler ve attachment id'lerini döndürür. Woo'ya URL yerine bu id'ler verilince Woo görseli YENİDEN İNDİRMEZ
 * → tedarikçi 403'ü hiç yaşanmaz. Best-effort: her görsel bağımsız, başarısız olan atlanır (ürün görselsiz de
 * olsa yayınlanabilsin). WP medya yükleme yalnız Application Password kimliğinde güvenilir çalışır; ck/cs
 * kanalında 401 dönebilir → boş liste (çağıran URL'e düşer). Sıra korunur.
 */
export async function wooSideloadImages(cred: ChannelCredentials, urls: string[]): Promise<number[]> {
  const ids: number[] = [];
  for (const url of urls.slice(0, 10)) {
    try {
      let referer: string | undefined;
      try { referer = new URL(url).origin + "/"; } catch { referer = undefined; }
      const res = await safeFetch(url, {
        headers: { "User-Agent": IMG_UA, Accept: "image/avif,image/webp,image/*,*/*;q=0.8", ...(referer ? { Referer: referer } : {}) },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) continue;
      const ct = res.headers.get("content-type")?.split(";")[0].trim() || "image/jpeg";
      const raw = ((url.split("/").pop() || "gorsel").split("?")[0] || "gorsel").replace(/[^\w.\-]/g, "_") || "gorsel";
      const fname = /\.(jpe?g|png|webp|gif|avif)$/i.test(raw) ? raw : raw + ".jpg";
      const up = await wpV2Request(cred, "/media", {
        method: "POST",
        headers: { "Content-Type": ct, "Content-Disposition": `attachment; filename="${fname}"` },
        body: buf,
        signal: AbortSignal.timeout(30000),
      });
      if (!up.ok) continue;
      const j = (await up.json()) as { id?: number };
      if (j.id) ids.push(Number(j.id));
    } catch { /* bu görseli atla */ }
  }
  return ids;
}

/** Velocity Storefront eklentisi REST kökü: <mağaza>/wp-json/velocity/v1 */
export async function vstRequest(cred: ChannelCredentials, path: string, init?: RequestInit): Promise<Response> {
  const base = cred.storeUrl.replace(/\/+$/, "") + "/wp-json/velocity/v1";
  return tracedFetch(cred.storeUrl, "vst", base + path, {
    ...init,
    headers: { Authorization: authHeader(cred), "Content-Type": "application/json", ...(init?.headers ?? {}) },
  }, path);
}

export interface VstStatus {
  installed: boolean; version?: string; wcActive?: boolean; wcVersion?: string | null;
  elementor?: boolean; elementorPro?: boolean; theme?: string; error?: string;
  /** Etkin temanın (stylesheet) sürümü — alt tema etkinse alt temanınki. */
  themeVersion?: string | null;
  /** Pivomart teması (eklenti ≥0.67): kurulu mu, ana tema olarak etkin mi (alt tema etkinken de true), sürüm. */
  pivomart?: { installed: boolean; active: boolean; version: string | null } | null;
  /** PivoAffiliate teması (eklenti ≥0.71): etkin mi, kendi başına (≥1.0.0) mı, /pivoaffiliate/* API'si var mı. */
  pivoaffiliate?: { installed: boolean; active: boolean; version: string | null; standalone: boolean; api: boolean } | null;
}

/** Velocity Storefront eklentisi kurulu mu + yetenekleri (/status public'tir, yoksa {installed:false}). */
export async function getVstStatus(cred: ChannelCredentials): Promise<VstStatus> {
  if (!cred.storeUrl || !/^https?:\/\//i.test(cred.storeUrl)) return { installed: false, error: "URL geçersiz" };
  try {
    const res = await vstRequest(cred, "/status");
    if (res.status === 404) return { installed: false }; // eklenti/uç yok
    if (!res.ok) return { installed: false, error: `HTTP ${res.status}` };
    const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!j || j.plugin !== "velocity-storefront") return { installed: false };
    return {
      installed: true,
      version: j.version ? String(j.version) : undefined,
      wcActive: !!j.wc_active,
      wcVersion: j.wc_version ? String(j.wc_version) : null,
      elementor: !!j.elementor_active,
      elementorPro: !!j.elementor_pro_active,
      theme: j.theme ? String(j.theme) : undefined,
      themeVersion: j.theme_version ? String(j.theme_version) : null,
      pivomart: j.pivomart && typeof j.pivomart === "object"
        ? { installed: !!(j.pivomart as Record<string, unknown>).installed, active: !!(j.pivomart as Record<string, unknown>).active, version: ((j.pivomart as Record<string, unknown>).version as string | null) ?? null }
        : null,
      pivoaffiliate: j.pivoaffiliate && typeof j.pivoaffiliate === "object"
        ? (({ installed, active, version, standalone, api }) => ({ installed: !!installed, active: !!active, version: (version as string | null) ?? null, standalone: !!standalone, api: !!api }))(j.pivoaffiliate as Record<string, unknown>)
        : null,
    };
  } catch (e) {
    return { installed: false, error: (e as Error).message };
  }
}

/** PivoSEO Companion eklentisi kurulu mu? Yetkisiz GET: eklenti yoksa WP "rest_no_route" (404) döner; varsa
 *  izin kontrolüne takılır (401/403) ya da 200 verir. true/false kesin; null = belirsiz (ağ/5xx) → çağıran eskisini korur. */
export async function probePivoseo(cred: ChannelCredentials): Promise<boolean | null> {
  if (!cred.storeUrl || !/^https?:\/\//i.test(cred.storeUrl)) return null;
  const path = "/pivoseo/v1/capabilities";
  try {
    const res = await tracedFetch(cred.storeUrl, "wp", cred.storeUrl.replace(/\/+$/, "") + "/wp-json" + path, { signal: AbortSignal.timeout(10_000) }, path);
    if (res.status === 404) {
      const j = (await res.json().catch(() => null)) as { code?: string } | null;
      return j?.code === "rest_no_route" ? false : null; // 404 HTML (WAF/yanlış URL) belirsizdir
    }
    if (res.ok || res.status === 401 || res.status === 403) return true;
    return null;
  } catch {
    return null;
  }
}

export interface WooTestResult { ok: boolean; error?: string; productCount?: number }

/** Bağlantıyı doğrular: /products?per_page=1 çeker. */
export async function testWooConnection(cred: ChannelCredentials): Promise<WooTestResult> {
  if (!cred.storeUrl) return { ok: false, error: "Mağaza URL'si boş." };
  if (!/^https?:\/\//i.test(cred.storeUrl)) return { ok: false, error: "Mağaza URL'si http(s):// ile başlamalı." };
  try {
    const res = await wooRequest(cred, "/products?per_page=1");
    if (res.ok) {
      const total = Number(res.headers.get("x-wp-total") ?? 0);
      return { ok: true, productCount: Number.isFinite(total) ? total : undefined };
    }
    let msg = `HTTP ${res.status}`;
    try { const j = await res.json(); if (j?.message) msg = String(j.message); } catch { /* json değil */ }
    if (res.status === 401 || res.status === 403) msg = `Kimlik doğrulama başarısız (anahtar/parola veya kullanıcı izinleri). ${msg}`;
    else if (res.status === 404) msg = "WooCommerce REST bulunamadı (URL yanlış ya da WooCommerce kurulu değil).";
    return { ok: false, error: msg };
  } catch (e) {
    return { ok: false, error: "Bağlantı kurulamadı: " + (e as Error).message };
  }
}
