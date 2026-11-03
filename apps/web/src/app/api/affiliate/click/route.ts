// Satın alma düğmesi ("Amazon'dan satın al", "Etsy'de gör" …) tıklaması: PivoAffiliate teması navigator.sendBeacon ile çağırır (oturumsuz, başka origin).
// Token imzalı (tenant · ürün · site) → withTenant ile sayılır. Botlar, aynı istemcinin 30 sn içindeki tekrarı ve IP başına
// 10 dakikada 60'ı aşan tıklama sayılmaz (şişirme sınırı; tek web süreci → bellek içi).
// Kişisel veri saklanmaz: tekrar süzgeci yalnız bellekte, IP'nin özetiyle tutulur.
import { createHash } from "node:crypto";
import { after } from "next/server";
import { recordAffiliateClick } from "@velocity/db";
import { verifyClickToken, clickSecret, isBotAgent, deviceOf } from "@/lib/affiliate/clickToken";

export const dynamic = "force-dynamic";

const recent = new Map<string, number>(); // (ip, token) → son sayılan tıklama (30 sn tekrar süzgeci)
const perIp = new Map<string, { n: number; since: number }>(); // ip → 10 dk'da sayılan tıklama (şişirme sınırı)
const WINDOW_MS = 30_000;
const IP_WINDOW_MS = 10 * 60_000;
const IP_MAX = 60;
const MAP_MAX = 20_000;

/** İstemci IP'si: nginx'in kendi yazdığı x-real-ip ($remote_addr); x-forwarded-for'un İLK halkası istemcinin uydurabileceği
 *  değerdir (nginx $proxy_add_x_forwarded_for ekleyerek iletir) → yalnız SON halka kullanılır. */
function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const xf = req.headers.get("x-forwarded-for");
  return xf ? (xf.split(",").pop() ?? "").trim() : "";
}

/** Ekleme sırasını koruyan Map'te en eskileri at (tam tarama yok → sahte anahtar selinde O(1)). */
function trim<K, V>(m: Map<K, V>) {
  if (m.size <= MAP_MAX) return;
  let drop = m.size - Math.floor(MAP_MAX * 0.8);
  for (const k of m.keys()) { if (drop-- <= 0) break; m.delete(k); }
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "cache-control": "no-store" };

async function handle(req: Request): Promise<Response> {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const secret = clickSecret();
  const ids = secret ? verifyClickToken(token, secret) : null;
  const ua = req.headers.get("user-agent");
  if (ids && !isBotAgent(ua)) {
    const now = Date.now();
    const ip = createHash("sha1").update(clientIp(req)).digest("base64url");
    const key = `${ip}|${token}`;
    const q = perIp.get(ip);
    const quota = q && q.since > now - IP_WINDOW_MS ? q : { n: 0, since: now };
    if ((recent.get(key) ?? 0) < now - WINDOW_MS && quota.n < IP_MAX) {
      recent.delete(key); recent.set(key, now); // sona taşı (en eski başta kalsın)
      perIp.delete(ip); perIp.set(ip, { n: quota.n + 1, since: quota.since });
      trim(recent); trim(perIp);
      after(() => recordAffiliateClick(ids.tenantId, ids.productId, ids.channelId, deviceOf(ua), ids.offerId).catch(() => false));
    }
  }
  return new Response(null, { status: 204, headers: CORS });
}

export const POST = handle;
export const GET = handle;
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
