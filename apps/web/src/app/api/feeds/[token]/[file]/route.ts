// Platform feedleri: /api/feeds/<token>/<platform>.xml — oturumsuz (token gizli), pivoxml'de üretilmiş
// gzip'li son çıktı servis edilir (her istekte üretim YOK). İstemci gzip kabul ediyorsa sıkıştırılmış gönderilir.
// If-Modified-Since destekli (değişmediyse 304). Her istek erişim günlüğüne yazılır (yanıttan SONRA, akışı bekletmez).
import { gunzipSync } from "node:zlib";
import { after } from "next/server";
import { getPlatformFeedFile, logPlatformFeedHit } from "@velocity/db";
import { classifyAgent } from "@/lib/siteFeeds/agents";

export const dynamic = "force-dynamic";

function clientIp(req: Request): string | null {
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0].trim() || null;
  return req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip") || null;
}

async function serve(req: Request, params: Promise<{ token: string; file: string }>, head: boolean): Promise<Response> {
  const started = Date.now();
  const { token, file } = await params;
  if (!/^[a-z0-9_-]{1,40}\.xml$/i.test(file)) return new Response("Not found", { status: 404 });
  const f = await getPlatformFeedFile(token).catch(() => null);
  if (!f) return new Response("Not found", { status: 404 }); // bilinmeyen token → günlüğe yazılacak feed yok
  const ua = req.headers.get("user-agent") ?? "";
  const gzip = /\bgzip\b/i.test(req.headers.get("accept-encoding") ?? "");
  const log = (status: number, bytes: number) => after(() => logPlatformFeedHit(f.tenantId, f.id, { bot: classifyAgent(ua), userAgent: ua, ip: clientIp(req), status, bytes, gzip, ms: Date.now() - started }).catch(() => {}));

  if (!f.enabled || !f.gz) { log(404, 0); return new Response("Not found", { status: 404 }); }
  const headers: Record<string, string> = {
    "content-type": "application/xml; charset=utf-8",
    "cache-control": "public, max-age=60",
    "x-robots-tag": "noindex",
    vary: "Accept-Encoding",
    ...(f.generatedAt ? { "last-modified": f.generatedAt.toUTCString() } : {}),
  };
  const ims = Date.parse(req.headers.get("if-modified-since") ?? "");
  if (f.generatedAt && Number.isFinite(ims) && Math.floor(f.generatedAt.getTime() / 1000) <= Math.floor(ims / 1000)) {
    log(304, 0);
    return new Response(null, { status: 304, headers });
  }
  const body = gzip ? new Uint8Array(f.gz) : new Uint8Array(gunzipSync(f.gz));
  log(200, head ? 0 : body.byteLength);
  if (gzip) headers["content-encoding"] = "gzip";
  return new Response(head ? null : body, { headers: { ...headers, "content-length": String(body.byteLength) } });
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string; file: string }> }): Promise<Response> {
  return serve(req, params, false);
}
export async function HEAD(req: Request, { params }: { params: Promise<{ token: string; file: string }> }): Promise<Response> {
  return serve(req, params, true);
}
