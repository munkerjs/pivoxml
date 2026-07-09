// Hepsiburada HTTP istemcisi — 3 ayrı servis alanı: MPOP (ürün/kategori), Listing (fiyat/stok/listeleme), OMS (sipariş).
// Kimlik: Basic base64(username:password) + zorunlu User-Agent = merchantId.
// DİKKAT: worker tsx "@/" alias'ını çözmez → bu katman İÇİNDE yalnız relative import kullan.
// DOĞRULA (birlikte revize): baz URL'ler ve uç yolları Hepsiburada geliştirici portalına (developers.hepsiburada.com)
// göre kontrol edilecek. SIT (test) alan adları "-sit" ekiyle ayrılır.
import type { ChannelCredentials } from "@velocity/db";

export type HbService = "mpop" | "listing" | "oms";

const BASES: Record<HbService, { prod: string; sit: string }> = {
  mpop: { prod: "https://mpop.hepsiburada.com", sit: "https://mpop-sit.hepsiburada.com" },
  listing: { prod: "https://listing-external.hepsiburada.com", sit: "https://listing-external-sit.hepsiburada.com" },
  oms: { prod: "https://oms-external.hepsiburada.com", sit: "https://oms-external-sit.hepsiburada.com" },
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

function hbHeaders(c: ChannelCredentials): Record<string, string> {
  // Hepsiburada panelinde tek gizli kimlik "Servis Anahtarı"dır → consumerSecret'te saklanır.
  // Kimlik: Basic base64(merchantId:serviceKey). (DOĞRULA: bazı Hepsiburada uçları Bearer {serviceKey}
  // ister; canlı SIT anahtarıyla ilk istekte 401 gelirse Bearer'a çevrilecek.)
  const serviceKey = (c.consumerSecret ?? "").trim();
  if (!serviceKey) throw new Error("Hepsiburada Servis Anahtarı tanımlı değil.");
  const merchantId = hbMerchantId(c);
  return {
    Authorization: "Basic " + Buffer.from(`${merchantId}:${serviceKey}`).toString("base64"),
    // Hepsiburada entegrasyon kuralı: User-Agent = merchantId (zorunlu).
    "User-Agent": merchantId,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

export async function hbRequest(c: ChannelCredentials, svc: HbService, path: string, init?: RequestInit): Promise<Response> {
  return fetch(hbBase(c, svc) + path, { ...init, headers: { ...hbHeaders(c), ...(init?.headers as Record<string, string> | undefined) } });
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
