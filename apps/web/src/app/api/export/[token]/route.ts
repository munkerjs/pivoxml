// Public XML servisi: /api/export/<token> — oturumsuz (middleware'de public).
// XML her istekte üretilmez; worker/elle üretilen son çıktı servis edilir.
import { getExportXmlByToken } from "@velocity/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  const found = await getExportXmlByToken(token).catch(() => null);
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(found.xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=60",
      "content-disposition": `inline; filename="${encodeURIComponent(found.name)}.xml"`,
    },
  });
}
