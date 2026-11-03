// Affiliate ürünün PivoXML videolarını (own_videos, 0194) bir siteye hazırlar — WORKER-GÜVENLİ (relative import).
// Dosya videoları MSC'deki gibi eklentinin /videos/sideload ucuyla sitenin medya kütüphanesine indirilir (eklenti ≥0.70.0;
// indirme sitede ARKA PLANDA, ilk çağrı "pending"). Hazır olana kadar — ya da eklenti desteklemiyorsa — `_pa_videos` kaydı
// uygulamanın herkese açık https adresini gösterir (tema `<video>` ile oynatır); bir sonraki yayında (Güncelle / gece tazelemesi)
// sitedeki adrese geçer. YouTube kaydı olduğu gibi gider.
import type { AffiliateOwnVideo, AffiliateVideo, ChannelCredentials } from "@velocity/db";
import { vstRequest } from "../woo/client";
import { ownVideoEntry } from "./publishPayload";

export interface AffiliateSiteVideos { videos: AffiliateVideo[]; warnings: string[] }

export async function resolveAffiliateOwnVideos(c: ChannelCredentials, list: AffiliateOwnVideo[], appBase: string | null): Promise<AffiliateSiteVideos> {
  const videos: AffiliateVideo[] = [];
  const warnings = new Set<string>();
  for (const v of list) {
    if (v.kind === "youtube") { const e = ownVideoEntry(v, { appBase }); if (e) videos.push(e); continue; }
    if (!appBase) { warnings.add("Video dosyası gönderilemedi: uygulamanın herkese açık https adresi tanımlı değil."); continue; }
    let siteUrl: string | null = null;
    try {
      const r = await vstRequest(c, "/videos/sideload", {
        method: "POST", signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ url: appBase.replace(/\/+$/, "") + v.url, key: `file:${v.url}`, title: v.title || v.name, mime: v.mime }),
      });
      const j = (await r.json().catch(() => null)) as { status?: string; url?: string; code?: string; message?: string } | null;
      if (r.ok && j?.status === "ready" && j.url) siteUrl = String(j.url);
      else if (r.status === 404 && (j?.code === "rest_no_route" || !j)) warnings.add("Sitedeki PivoXML eklentisi video dosyası almayı desteklemiyor (≥0.70.0 gerekli); video PivoXML adresinden oynatılıyor.");
      // pending / geçici hata: şimdilik PivoXML adresi; sonraki yayında sitedeki adrese geçer.
    } catch { /* site geçici erişilemez → PivoXML adresi */ }
    const e = ownVideoEntry(v, { siteUrl, appBase });
    if (e) videos.push(e);
  }
  return { videos, warnings: [...warnings] };
}
