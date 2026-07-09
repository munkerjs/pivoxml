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

/** Kimlik-dışı ortak başlıklar. Hepsiburada kuralı: User-Agent = merchantId (zorunlu). */
function hbBaseHeaders(c: ChannelCredentials): Record<string, string> {
  return {
    "User-Agent": hbMerchantId(c),
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

/** Servis Anahtarı (tek gizli kimlik) → consumerSecret'te saklanır. */
function hbServiceKey(c: ChannelCredentials): string {
  const k = (c.consumerSecret ?? "").trim();
  if (!k) throw new Error("Hepsiburada Servis Anahtarı tanımlı değil.");
  return k;
}

// Hepsiburada'nın tek "Servis Anahtarı" kimliği iki şemadan biriyle sunulabiliyor:
//  1) Basic base64(merchantId:serviceKey)   2) Bearer serviceKey
// Portal WebFetch'e kapalı olduğundan hangisi olduğunu deneyerek buluyoruz: önce Basic,
// 401 gelirse Bearer. Çalışan şema süreç boyunca önbelleğe alınır (gereksiz çift istek olmasın).
type HbScheme = "basic" | "bearer";
const schemeCache = new Map<string, HbScheme>();
function schemeKey(c: ChannelCredentials): string { return `${c.testMode ? "sit" : "prod"}:${hbMerchantId(c)}`; }

function hbAuth(c: ChannelCredentials, scheme: HbScheme): string {
  const key = hbServiceKey(c);
  return scheme === "basic"
    ? "Basic " + Buffer.from(`${hbMerchantId(c)}:${key}`).toString("base64")
    : "Bearer " + key;
}

export async function hbRequest(c: ChannelCredentials, svc: HbService, path: string, init?: RequestInit): Promise<Response> {
  const url = hbBase(c, svc) + path;
  const base = { ...hbBaseHeaders(c), ...(init?.headers as Record<string, string> | undefined) };
  const cached = schemeCache.get(schemeKey(c));
  const order: HbScheme[] = cached ? [cached] : ["basic", "bearer"];
  let res: Response | null = null;
  for (let i = 0; i < order.length; i++) {
    res = await fetch(url, { ...init, headers: { ...base, Authorization: hbAuth(c, order[i]) } });
    if (res.status !== 401) { schemeCache.set(schemeKey(c), order[i]); return res; }
    // 401 + denenecek başka şema varsa gövdeyi tüket ve sıradakini dene.
    if (i < order.length - 1) await res.text().catch(() => {});
  }
  return res!;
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
