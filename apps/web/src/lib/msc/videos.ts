// Ürün videoları (Fotoğraf & Video) — SAF modül (db/node importu YOK): istemci formu, yükleme ucu ve yayın kullanır.
// Kart iki tür video tutar: YouTube (yalnız 11 karakterlik kimlik) ya da PivoXML'e yüklenmiş dosya (/uploads/videos/…).
// Siteye Woo meta `_pm_videos` (JSON) gider; Pivomart ürün görselinin köşesinde "Videoyu İzle" butonunu buna göre basar.
import type { MscVideo } from "@velocity/db";

export const VIDEO_MAX = 10;
export const VIDEO_MAX_BYTES = 500 * 1024 * 1024;
/** Parça boyutu: nginx gövde sınırı 12 MB, Next ara katmanı 10 MB → 6 MB güvenli. */
export const VIDEO_CHUNK_BYTES = 6 * 1024 * 1024;
export const VIDEO_MIMES: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm" };
/** Yüklenen dosyanın yolu: tahmin edilemez ad, yalnız mp4/webm. */
export const VIDEO_FILE_RE = /^\/uploads\/videos\/v-[a-f0-9]{32}\.(mp4|webm)$/;
/** Siteye giden meta anahtarı (Pivomart okur). */
export const VIDEO_META = "_pm_videos";

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** YouTube bağlantısından video kimliği: watch?v=, youtu.be/, shorts/, embed/, live/, nocookie; çıplak kimlik de olur. */
export function parseYouTube(input: string): string | null {
  const s = (input ?? "").trim();
  if (YT_ID.test(s)) return s;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/);
      if (m) id = m[2];
    }
  }
  return id && YT_ID.test(id) ? id : null;
}

const cleanTitle = (t: unknown) => (typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, 120) : "");

/** Gelen listeyi doğrular: bilinmeyen/bozuk kayıt atılır, aynı video tekrarlanmaz, en fazla VIDEO_MAX. */
export function normalizeMscVideos(raw: unknown): MscVideo[] {
  if (!Array.isArray(raw)) return [];
  const out: MscVideo[] = [];
  const seen = new Set<string>();
  for (const v of raw) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const title = cleanTitle(o.title);
    let item: MscVideo | null = null;
    if (o.kind === "youtube") {
      const id = parseYouTube(String(o.id ?? ""));
      if (id) item = { kind: "youtube", id, ...(title ? { title } : {}) };
    } else if (o.kind === "file") {
      const url = String(o.url ?? "");
      const ext = url.split(".").pop() ?? "";
      const mime = ext === "webm" ? "video/webm" : "video/mp4";
      const size = Number(o.size);
      if (VIDEO_FILE_RE.test(url)) {
        item = {
          kind: "file", url, mime,
          name: cleanTitle(o.name) || url.split("/").pop()!,
          size: Number.isFinite(size) && size > 0 ? Math.round(size) : 0,
          ...(title ? { title } : {}),
        };
      }
    }
    if (!item) continue;
    const key = videoKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= VIDEO_MAX) break;
  }
  return out;
}

/** Videonun kimliği (tekrar denetimi + sitedeki dosyanın eşleştirme anahtarı). */
export const videoKey = (v: MscVideo) => (v.kind === "youtube" ? `yt:${v.id}` : `file:${v.url}`);

/** Siteye son gönderilen listeyle karşılaştırmak için kararlı özet (sıra + başlık dahil). Boş liste = "". */
export function videosHash(list: MscVideo[]): string {
  if (!list.length) return "";
  const s = list.map((v) => `${videoKey(v)}|${v.title ?? ""}`).join("\n");
  // FNV-1a 32 bit ×2 (farklı tohum) — kriptografik değil; yalnız "değişti mi" sorusu için.
  const h = (seed: number) => {
    let x = seed >>> 0;
    for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
    return x.toString(16).padStart(8, "0");
  };
  return `v1:${list.length}:${h(2166136261)}${h(0x811c9dc5 ^ 0x5bd1e995)}`;
}

/** Sitedeki karşılık: YouTube kimliği ya da sitenin medya kütüphanesindeki dosya. */
export type SiteVideo = { type: "youtube"; id: string; title?: string } | { type: "file"; url: string; mime: string; title?: string };

/** `_pm_videos` meta değeri (JSON). Boş liste "[]" yazılır → sitedeki eski videolar kalkar. */
export function siteVideosMeta(list: SiteVideo[]): string {
  return JSON.stringify(list.map((v) => (v.type === "youtube"
    ? { type: "youtube", id: v.id, ...(v.title ? { title: v.title } : {}) }
    : { type: "file", url: v.url, mime: v.mime, ...(v.title ? { title: v.title } : {}) })));
}

/** Panelde gösterim: YouTube küçük resmi. */
export const youTubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Dosya boyutunu okunur yaz (MB). */
export function formatBytes(n: number): string {
  if (!n) return "";
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(n >= 100 * 1024 * 1024 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Dosyanın ilk baytlarından video türü (istemcinin bildirdiği türe güvenilmez). */
export function sniffVideoMime(head: Uint8Array): string | null {
  if (head.length >= 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return "video/mp4"; // ....ftyp
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "video/webm"; // EBML
  return null;
}
