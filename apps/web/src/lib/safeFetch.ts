// SSRF koruması: sunucu tarafı, kullanıcı/tenant kaynaklı URL fetch'leri buradan geçmeli.
// http/https şeması zorunlu; hostname çözülür ve özel/loopback/link-local/metadata aralıkları reddedilir;
// yönlendirmeler (redirect) her adımda yeniden doğrulanır (DNS-rebind penceresini daraltır).
// DİKKAT: worker tsx "@/" çözmez → yalnız node builtin + relative import.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** IPv4 özel/ayrılmış aralık mı? */
function isPrivateV4(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true; // parse edilemezse güvenli tarafta
  const [a, b] = p;
  return (
    a === 0 ||                                   // 0.0.0.0/8
    a === 10 ||                                  // 10/8
    a === 127 ||                                 // loopback
    (a === 169 && b === 254) ||                  // link-local + cloud metadata (169.254.169.254)
    (a === 172 && b >= 16 && b <= 31) ||         // 172.16/12
    (a === 192 && b === 168) ||                  // 192.168/16
    (a === 100 && b >= 64 && b <= 127) ||        // 100.64/10 CGNAT
    a >= 224                                     // multicast/reserved (224+)
  );
}

/** IPv6 özel/ayrılmış aralık mı? (mapped v4 dahil) */
function isPrivateV6(ip: string): boolean {
  const s = ip.toLowerCase();
  if (s === "::1" || s === "::") return true;
  if (s.startsWith("fc") || s.startsWith("fd")) return true; // fc00::/7 unique-local
  if (s.startsWith("fe8") || s.startsWith("fe9") || s.startsWith("fea") || s.startsWith("feb")) return true; // fe80::/10 link-local
  const mapped = s.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/); // ::ffff:a.b.c.d
  if (mapped) return isPrivateV4(mapped[1]);
  return false;
}

function isPrivateIp(ip: string): boolean {
  return isIP(ip) === 6 ? isPrivateV6(ip) : isPrivateV4(ip);
}

/** URL güvenli (public, http/https) mi — değilse fırlatır. Fetch'ten ÖNCE çağrılır (headless dahil). */
export async function assertPublicUrl(urlStr: string): Promise<void> {
  let u: URL;
  try { u = new URL(urlStr); } catch { throw new Error("Geçersiz URL"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Yalnız http/https URL'lerine izin verilir");
  const host = u.hostname;
  if (isIP(host)) { if (isPrivateIp(host)) throw new Error("Özel/dahili adreslere erişim engellendi"); return; }
  let addrs: { address: string }[];
  try { addrs = await lookup(host, { all: true }); } catch { throw new Error("Host çözümlenemedi"); }
  if (!addrs.length) throw new Error("Host çözümlenemedi");
  for (const a of addrs) if (isPrivateIp(a.address)) throw new Error("Özel/dahili adreslere erişim engellendi");
}

/** Varsayılan fetch timeout (ms). Çağıran init.signal verirse o kullanılır (bu aşılır).
 *  Amaç: yavaş/asılı kalan bir kaynak sunucunun fetch'i (ve worker'da feed kilidini/slotu)
 *  süresiz tutmasını engellemek. Büyük XML feed'leri için çağıran daha uzun bir signal geçebilir. */
const DEFAULT_TIMEOUT_MS = 120_000;

/** fetch drop-in'i: URL'i (ve her redirect hedefini) doğrular + timeout uygular.
 *  timeout: init.signal yoksa DEFAULT_TIMEOUT_MS'lik bir AbortSignal.timeout kullanılır; verilen
 *  signal (varsa) redirect zinciri boyunca korunur ki toplam süre tek bütçeden sayılsın. */
export async function safeFetch(urlStr: string, init: RequestInit = {}, depth = 0): Promise<Response> {
  await assertPublicUrl(urlStr);
  const signal = init.signal ?? AbortSignal.timeout(DEFAULT_TIMEOUT_MS);
  // Dış kaynaklar (feed XML'i, görsel…) HER ZAMAN taze çekilir — Next'in fetch sarmalayıcısı
  // bunları önbelleğe almasın (çağıran isterse init.cache ile ezebilir).
  const res = await fetch(urlStr, { cache: "no-store", ...init, signal, redirect: "manual" });
  const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
  if (loc && depth < 4) {
    const next = new URL(loc, urlStr).toString();
    return safeFetch(next, { ...init, signal }, depth + 1);
  }
  return res;
}
