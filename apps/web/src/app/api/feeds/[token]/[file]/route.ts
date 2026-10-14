// Platform feedleri: /api/feeds/<token>/<platform>.xml — oturumsuz (token gizli), pivoxml'de üretilmiş
// gzip'li son çıktı servis edilir (her istekte üretim YOK). İstemci gzip kabul ediyorsa sıkıştırılmış gönderilir.
import { gunzipSync } from "node:zlib";
import { getPlatformFeedFile } from "@velocity/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ token: string; file: string }> }): Promise<Response> {
  const { token, file } = await params;
  if (!/^[a-z0-9_-]{1,40}\.xml$/i.test(file)) return new Response("Not found", { status: 404 });
  const f = await getPlatformFeedFile(token).catch(() => null);
  if (!f) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = {
    "content-type": "application/xml; charset=utf-8",
    "cache-control": "public, max-age=300",
    "x-robots-tag": "noindex",
    vary: "Accept-Encoding",
    ...(f.generatedAt ? { "last-modified": f.generatedAt.toUTCString() } : {}),
  };
  if (/\bgzip\b/i.test(req.headers.get("accept-encoding") ?? "")) return new Response(new Uint8Array(f.gz), { headers: { ...headers, "content-encoding": "gzip" } });
  return new Response(new Uint8Array(gunzipSync(f.gz)), { headers });
}
