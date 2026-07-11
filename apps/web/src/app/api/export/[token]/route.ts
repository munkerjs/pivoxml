// Public XML servisi: /api/export/<token> — oturumsuz (middleware'de public).
// XML her istekte üretilmez; worker/elle üretilen son çıktı servis edilir.
// IP kısıtlaması: export'ta izinli IP listesi doluysa yalnız o IP'ler erişebilir (403 aksi halde).
import { getExportXmlByToken } from "@velocity/db";

export const dynamic = "force-dynamic";

/** İstek yapan istemcinin IP'si: X-Forwarded-For (ilk sıradaki) → X-Real-IP. Reverse proxy arkasında bunlar dolar. */
function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return (req.headers.get("x-real-ip") ?? "").trim();
}

/** IPv6-mapped IPv4 (::ffff:1.2.3.4) normalize. */
function normIp(ip: string): string {
  return ip.replace(/^::ffff:/i, "").trim();
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  const found = await getExportXmlByToken(token).catch(() => null);
  if (!found) return new Response("Not found", { status: 404 });

  const allow = found.allowedIps ?? [];
  if (allow.length > 0) {
    const ip = normIp(clientIp(req));
    const ok = allow.some((a) => normIp(a) === ip);
    if (!ok) return new Response(`Erişim reddedildi (IP: ${ip || "bilinmiyor"})`, { status: 403 });
  }

  return new Response(found.xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=60",
      "content-disposition": `inline; filename="${encodeURIComponent(found.name)}.xml"`,
    },
  });
}
