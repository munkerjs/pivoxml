// n11 HTTP istemcisi — yeni REST API (api.n11.com). Kimlik: header'da appkey + appsecret ("no auth").
// consumerKey = appKey, consumerSecret = appSecret. sellerId n11 REST'te yol parçası olarak KULLANILMAZ (opsiyonel).
// DİKKAT: worker tsx "@/" alias'ını çözmez → bu katman İÇİNDE yalnız relative import kullan.
import type { ChannelCredentials } from "@velocity/db";

const BASE = "https://api.n11.com";
// Tüm gönderimlerde aynı entegratör ismi iletilmeli (n11 kuralı).
export const N11_INTEGRATOR = "Velocity";

export function n11Base(): string { return BASE; }

function n11Headers(c: ChannelCredentials): Record<string, string> {
  const appkey = c.consumerKey ?? "", appsecret = c.consumerSecret ?? "";
  if (!appkey || !appsecret) throw new Error("n11 appkey/appsecret tanımlı değil.");
  return { appkey, appsecret, "Content-Type": "application/json", Accept: "application/json" };
}

export async function n11Request(c: ChannelCredentials, path: string, init?: RequestInit): Promise<Response> {
  return fetch(BASE + path, { ...init, headers: { ...n11Headers(c), ...(init?.headers as Record<string, string> | undefined) } });
}

/** n11 hata gövdesini okunur mesaja çevirir. */
export async function n11Error(res: Response): Promise<string> {
  let msg = `HTTP ${res.status}`;
  try {
    const t = await res.text();
    try {
      const j = JSON.parse(t) as { errors?: { message?: string }[]; message?: string; result?: { errorMessage?: string } };
      if (Array.isArray(j.errors) && j.errors.length) msg = j.errors.map((e) => e.message).filter(Boolean).join(" | ") || msg;
      else if (j.message) msg = j.message;
      else if (j.result?.errorMessage) msg = j.result.errorMessage;
      else if (t && !t.trimStart().startsWith("<")) msg = `${msg}: ${t.slice(0, 200)}`;
    } catch { if (t && !t.trimStart().startsWith("<")) msg = `${msg}: ${t.slice(0, 200)}`; }
  } catch { /* gövde okunamadı */ }
  if (res.status === 401) msg = "Yetkilendirme hatası — appkey/appsecret'i kontrol edin. (" + msg + ")";
  return msg;
}
