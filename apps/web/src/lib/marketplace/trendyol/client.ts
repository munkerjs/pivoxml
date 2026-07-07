// Trendyol HTTP istemcisi — YENİ apigw şeması (integration/*).
// NOT (2026-07-06, canlı testle doğrulandı): eski sapigw/stagesapigw uçları Cloudflare 403
// veriyor (Trendyol e-postalarındaki örnek URL'ler eski şema!); apigw stage gerçek anahtarla 200.
import type { ChannelCredentials } from "@velocity/db";

const PROD_BASE = "https://apigw.trendyol.com/integration";
const STAGE_BASE = "https://stageapigw.trendyol.com/integration";

export function tyBase(c: ChannelCredentials): string {
  return c.testMode ? STAGE_BASE : PROD_BASE;
}

/** Satıcı ID (Trendyol "Cari ID"). */
export function tySellerId(c: ChannelCredentials): string {
  const sid = (c.sellerId ?? "").trim();
  if (!sid) throw new Error("Satıcı ID (Cari ID) tanımlı değil.");
  return sid;
}

function tyHeaders(c: ChannelCredentials): Record<string, string> {
  const key = c.consumerKey ?? "", secret = c.consumerSecret ?? "";
  if (!key || !secret) throw new Error("Trendyol API Key/Secret tanımlı değil.");
  return {
    Authorization: "Basic " + Buffer.from(`${key}:${secret}`).toString("base64"),
    // Trendyol entegrasyon kuralı: User-Agent = "{sellerId} - SelfIntegration"
    "User-Agent": `${tySellerId(c)} - SelfIntegration`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

export async function tyRequest(c: ChannelCredentials, path: string, init?: RequestInit): Promise<Response> {
  return fetch(tyBase(c) + path, { ...init, headers: { ...tyHeaders(c), ...(init?.headers as Record<string, string> | undefined) } });
}

/** Trendyol hata gövdesini okunur mesaja çevirir ({errors:[{message}]} / {message} / düz metin). */
export async function tyError(res: Response): Promise<string> {
  let msg = `HTTP ${res.status}`;
  try {
    const t = await res.text();
    try {
      const j = JSON.parse(t) as { errors?: { message?: string }[]; message?: string };
      if (Array.isArray(j.errors) && j.errors.length) msg = j.errors.map((e) => e.message).filter(Boolean).join(" | ") || msg;
      else if (j.message) msg = j.message;
      else if (t && !t.trimStart().startsWith("<")) msg = `${msg}: ${t.slice(0, 200)}`;
    } catch { if (t && !t.trimStart().startsWith("<")) msg = `${msg}: ${t.slice(0, 200)}`; }
  } catch { /* gövde okunamadı */ }
  if (res.status === 401) msg = "Yetkilendirme hatası — API Key/Secret'ı kontrol edin. (" + msg + ")";
  if (res.status === 403) msg = "Erişim reddedildi — Satıcı ID ile API anahtarı eşleşmiyor olabilir. (" + msg + ")";
  return msg;
}
