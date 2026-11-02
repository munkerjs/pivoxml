// "Amazon'dan satın al" tıklaması: PivoAffiliate teması navigator.sendBeacon ile çağırır (oturumsuz, başka origin).
// Token imzalı (tenant · ürün · site) → withTenant ile sayılır. Botlar ve aynı istemcinin 30 sn içindeki tekrarı sayılmaz.
// Kişisel veri saklanmaz: tekrar süzgeci yalnız bellekte, IP'nin özetiyle tutulur.
import { createHash } from "node:crypto";
import { after } from "next/server";
import { recordAffiliateClick } from "@velocity/db";
import { verifyClickToken, clickSecret, isBotAgent, deviceOf } from "@/lib/affiliate/clickToken";

export const dynamic = "force-dynamic";

const recent = new Map<string, number>();
const WINDOW_MS = 30_000;

function clientIp(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  return (xf ? xf.split(",")[0].trim() : "") || req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip") || "";
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "cache-control": "no-store" };

async function handle(req: Request): Promise<Response> {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const secret = clickSecret();
  const ids = secret ? verifyClickToken(token, secret) : null;
  const ua = req.headers.get("user-agent");
  if (ids && !isBotAgent(ua)) {
    const now = Date.now();
    const key = createHash("sha1").update(`${clientIp(req)}|${token}`).digest("base64url");
    if ((recent.get(key) ?? 0) < now - WINDOW_MS) {
      recent.set(key, now);
      if (recent.size > 5000) for (const [k, t] of recent) if (t < now - WINDOW_MS) recent.delete(k);
      after(() => recordAffiliateClick(ids.tenantId, ids.productId, ids.channelId, deviceOf(ua)).catch(() => false));
    }
  }
  return new Response(null, { status: 204, headers: CORS });
}

export const POST = handle;
export const GET = handle;
export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }); }
