// Kart videolarını bir siteye hazırlar — WORKER-GÜVENLİ (relative import). YouTube kimliği olduğu gibi gider; dosya
// videoları eklentinin /videos/sideload ucuyla sitenin medya kütüphanesine indirilir. İndirme sitede ARKA PLANDA
// yapılır (500 MB'lık dosya istek süresine sığmaz): uç ilk çağrıda "pending" döner, dosya hazır olunca "ready" + adres.
// Hazır olmayan dosya meta'ya yazılmaz; çağıran yayını "videos" alanıyla senkron sırasına bırakır (≤5 dk'da tamamlanır).
import type { ChannelCredentials, MscVideo } from "@velocity/db";
import { vstRequest } from "../woo/client";
import { toAbsoluteImage } from "./publishCore";
import { siteVideosMeta, videoKey, type SiteVideo } from "./videos";

export interface SiteVideosResult {
  /** `_pm_videos` meta değeri (yalnız sitede hazır videolar). */
  meta: string;
  /** Tüm videolar sitede hazır → özet (videos_hash) kaydedilebilir. */
  complete: boolean;
  /** Sitede indirme sürüyor/geçici hata → senkron sırası yeniden denesin. */
  retry: boolean;
  warnings: string[];
}

export async function resolveSiteVideos(c: ChannelCredentials, list: MscVideo[]): Promise<SiteVideosResult> {
  const out: SiteVideo[] = [];
  const warnings = new Set<string>();
  let retry = false;
  for (const v of list) {
    const title = v.title || undefined;
    if (v.kind === "youtube") { out.push({ type: "youtube", id: v.id, ...(title ? { title } : {}) }); continue; }
    const abs = toAbsoluteImage(v.url);
    if (!abs) { warnings.add("Video dosyası gönderilemedi: uygulamanın genel adresi (APP_URL) tanımlı değil."); continue; }
    try {
      const r = await vstRequest(c, "/videos/sideload", {
        method: "POST", signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ url: abs, key: videoKey(v), title: title ?? v.name, mime: v.mime }),
      });
      const j = (await r.json().catch(() => null)) as { status?: string; url?: string; mime?: string; message?: string; code?: string } | null;
      if (r.status === 404 && (j?.code === "rest_no_route" || !j)) {
        warnings.add("Sitedeki PivoXML eklentisi video dosyası almayı desteklemiyor (≥0.70.0 gerekli). YouTube videoları gönderildi; dosyalar için eklentiyi güncelleyin.");
        continue;
      }
      if (r.ok && j?.status === "ready" && j.url) { out.push({ type: "file", url: String(j.url), mime: String(j.mime || v.mime), ...(title ? { title } : {}) }); continue; }
      if (r.ok && j?.status === "pending") { retry = true; continue; }
      warnings.add(`Video siteye indirilemedi (${v.name}): ${j?.message ?? `HTTP ${r.status}`}`);
      retry = true;
    } catch (e) {
      warnings.add(`Video siteye gönderilemedi (${v.name}): ${(e as Error).message}`);
      retry = true;
    }
  }
  // Bir dosya bile hazır değilse liste tamam sayılmaz → özet kaydedilmez.
  const allReady = out.length === list.length;
  return { meta: siteVideosMeta(out), complete: allReady, retry: !allReady && retry, warnings: [...warnings] };
}
