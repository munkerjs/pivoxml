// Feed'in XML'ini kullanıcının bilgisayarına indirir (tedarikçi kimlik bilgileri sunucuda kalır).
// DİKKAT: ham XML'i ARŞİVLEMİYORUZ (100 binlik feed yüzlerce MB) → bu route dosyayı KAYNAKTAN
// ŞİMDİ indirir; senkron anındaki kopya değildir. Tedarikçi arada güncellediyse farklı olabilir.
import { getFeed, getFeedAuthPassword } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { buildFeedFetchHeaders } from "@/lib/feeds/auth";
import { safeFetch } from "@/lib/safeFetch";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const tid = await currentTenantId();
  if (!tid) return new Response("Oturum yok.", { status: 401 });
  const { id } = await ctx.params;

  // RLS: getFeed yalnız bu tenant'ın feed'ini döner → başkasının XML'i indirilemez.
  const feed = await getFeed(tid, id);
  if (!feed) return new Response("Feed bulunamadı.", { status: 404 });
  if (!feed.xmlUrl) return new Response("Bu feed'de XML URL tanımlı değil.", { status: 400 });

  const password = (await getFeedAuthPassword(tid, id)) ?? undefined;
  const headers = buildFeedFetchHeaders(feed, password); // no-cache başlıkları dâhil → taze kopya

  let res: Response;
  try {
    res = await safeFetch(feed.xmlUrl, { headers, signal: AbortSignal.timeout(5 * 60_000) });
  } catch (e) {
    return new Response(`XML alınamadı: ${(e as Error).message}`, { status: 502 });
  }
  if (!res.ok || !res.body) return new Response(`XML alınamadı (HTTP ${res.status}).`, { status: 502 });

  const slug = (feed.name || "feed").toLowerCase()
    .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "feed";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

  // Gövdeyi belleğe almadan doğrudan akıt (büyük dosyada RAM şişmesin).
  return new Response(res.body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-${stamp}.xml"`,
      "Cache-Control": "no-store",
    },
  });
}
