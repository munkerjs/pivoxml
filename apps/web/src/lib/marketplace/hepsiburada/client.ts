// Hepsiburada HTTP istemcisi — 3 ayrı servis alanı: MPOP (ürün/kategori), Listing (fiyat/stok/listeleme), OMS (sipariş).
// Kimlik: Basic base64(username:password) + zorunlu User-Agent = merchantId.
// DİKKAT: worker tsx "@/" alias'ını çözmez → bu katman İÇİNDE yalnız relative import kullan.
// DOĞRULA (birlikte revize): baz URL'ler ve uç yolları Hepsiburada geliştirici portalına (developers.hepsiburada.com)
// göre kontrol edilecek. SIT (test) alan adları "-sit" ekiyle ayrılır.
import type { ChannelCredentials } from "@velocity/db";

export type HbService = "mpop" | "listing" | "oms" | "diskonto";

const BASES: Record<HbService, { prod: string; sit: string }> = {
  mpop: { prod: "https://mpop.hepsiburada.com", sit: "https://mpop-sit.hepsiburada.com" },
  listing: { prod: "https://listing-external.hepsiburada.com", sit: "https://listing-external-sit.hepsiburada.com" },
  oms: { prod: "https://oms-external.hepsiburada.com", sit: "https://oms-external-sit.hepsiburada.com" },
  diskonto: { prod: "https://diskonto-external.hepsiburada.com", sit: "https://diskonto-external-sit.hepsiburada.com" },
};

export function hbBase(c: ChannelCredentials, svc: HbService): string {
  const b = BASES[svc];
  return c.testMode ? b.sit : b.prod;
}

/** Satıcı/Merchant ID (Hepsiburada merchantId, GUID). Yol parçalarında ve User-Agent'ta kullanılır. */
export function hbMerchantId(c: ChannelCredentials): string {
  const id = (c.sellerId ?? "").trim();
  if (!id) throw new Error("Merchant ID tanımlı değil.");
  return id;
}

/** Developer Username (User-Agent başlığı; ör. "firma_dev") → consumerKey'de saklanır. Basic username DEĞİL! */
function hbUserAgent(c: ChannelCredentials): string {
  const ua = (c.consumerKey ?? "").trim();
  if (!ua) throw new Error("Hepsiburada Kullanıcı Adı (User-Agent) tanımlı değil.");
  return ua;
}

/** Secret Key (Basic parolası) → consumerSecret'te (şifreli) saklanır. */
function hbSecretKey(c: ChannelCredentials): string {
  const k = (c.consumerSecret ?? "").trim();
  if (!k) throw new Error("Hepsiburada Secret Key tanımlı değil.");
  return k;
}

/** Hepsiburada kimliği (Hepsiburada'nın ilettiği resmi model):
 *  - Authorization: Basic base64(merchantId : secretKey)
 *  - User-Agent: {developerUsername}  (merchantId DEĞİL — 401'in eski sebebi buydu) */
function hbHeaders(c: ChannelCredentials): Record<string, string> {
  return {
    Authorization: "Basic " + Buffer.from(`${hbMerchantId(c)}:${hbSecretKey(c)}`).toString("base64"),
    "User-Agent": hbUserAgent(c),
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

export async function hbRequest(c: ChannelCredentials, svc: HbService, path: string, init?: RequestInit): Promise<Response> {
  const headers = { ...hbHeaders(c), ...(init?.headers as Record<string, string> | undefined) };
  // Multipart (dosya import) isteklerinde Content-Type'ı fetch kendi (boundary ile) koyar → JSON tipini kaldır.
  if (typeof FormData !== "undefined" && init?.body instanceof FormData) delete (headers as Record<string, string>)["Content-Type"];
  return fetch(hbBase(c, svc) + path, { ...init, headers });
}

/** Hepsiburada hata gövdesini okunur mesaja çevirir. */
export async function hbError(res: Response): Promise<string> {
  let msg = `HTTP ${res.status}`;
  try {
    const t = await res.text();
    try {
      const j = JSON.parse(t) as { message?: string; errors?: { message?: string }[]; error?: string };
      if (Array.isArray(j.errors) && j.errors.length) msg = j.errors.map((e) => e.message).filter(Boolean).join(" | ") || msg;
      else if (j.message) msg = j.message;
      else if (j.error) msg = j.error;
      else if (t && !t.trimStart().startsWith("<")) msg = `${msg}: ${t.slice(0, 200)}`;
    } catch { if (t && !t.trimStart().startsWith("<")) msg = `${msg}: ${t.slice(0, 200)}`; }
  } catch { /* gövde okunamadı */ }
  if (res.status === 401) msg = "Yetkilendirme hatası — kullanıcı adı/parola. (" + msg + ")";
  if (res.status === 403) msg = "Erişim reddedildi — Merchant ID ile kimlik eşleşmiyor olabilir. (" + msg + ")";
  return msg;
}
