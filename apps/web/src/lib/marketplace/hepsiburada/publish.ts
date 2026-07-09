// Hepsiburada'ya ÖZEL yayın (Katalog Ürün Entegrasyonu) yardımcıları — Trendyol'dan farklı model:
// kategori attribute + enum değerleri ayrı uçtan; ürün gönderimi multipart .json DOSYA; alanlar Türkçe
// (UrunAdi/Marka string/price virgüllü/VaryantGroupID); listing anahtarı merchantSku.
// DİKKAT: worker tsx "@/" alias çözmez → yalnız relative import.
import type { ChannelCredentials } from "@velocity/db";
import { hbRequest, hbError, hbMerchantId } from "./client";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface HbAttributeValue { id: string; value: string }
export interface HbAttribute {
  id: string; name: string; mandatory: boolean; isEnum: boolean; multiValue: boolean; variant: boolean;
  isImage: boolean; // görsel niteliği (Paket Görseli vb.) → formda MSC görseliyle ön-doldurulur
  values: HbAttributeValue[];
}

// Hepsiburada varyant nitelikleri id'si `_variant_property` ile biter (import örneği: renk_variant_property).
const isVariantId = (id: string) => /_variant_property$/i.test(id);

// Temel ürün alanları (MSC'den otomatik doldurulan sabit import alanları) — "Nitelikler"de GÖSTERİLMEZ,
// çünkü ürün adı/barkod/görsel/fiyat/stok/KDV/açıklama/marka/garanti/desi vb. zaten formdan ve karttan gelir.
const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/[^a-z0-9]/g, "");
// SADECE import'un sabit alanlarına birebir karşılık gelen metin alanları gizlenir (MSC'den otomatik).
const BASE_FIELDS = new Set([
  "merchantsku", "varyantgroupid", "barcode", "barkod",
  "urunadi", "productname", "urunismi", "isim",
  "urunaciklamasi", "productdescription", "aciklama",
  "marka", "brand", "garantisuresi", "warrantyperiod", "warranty", "garanti",
  "kg", "desi", "agirlik", "taxvatrate", "kdv", "vat", "vergi",
  "price", "fiyat", "stock", "stok", "video1", "video",
]);
// Numaralı ana görseller (Image1..10 / Görsel1..10) — buildHbImportBody bunları MSC'den gönderir → gizle.
const isNumberedImage = (s: string) => /^(image|gorsel|resim|img)\d+$/.test(s);
// Görsel niteliği mi (Paket Görseli, Kutu Görseli vb. — numaralı olmayan) → gösterilir ama otomatik doldurulur.
const isImageAttr = (id: string, name: string) => {
  const a = norm(id), b = norm(name);
  return /gorsel|resim|image|img/.test(a) || /gorsel|resim|image|img/.test(b);
};
const isBaseField = (id: string, name: string) => {
  const a = norm(id), b = norm(name);
  return BASE_FIELDS.has(a) || BASE_FIELDS.has(b) || isNumberedImage(a) || isNumberedImage(b);
};

/** Kategori nitelikleri (SADECE kategoriye özel; temel ürün alanları hariç) + enum değerleri (ayrı uçtan). */
export async function hbCategoryAttributes(c: ChannelCredentials, categoryId: number): Promise<HbAttribute[]> {
  const res = await hbRequest(c, "mpop", `/product/api/categories/${categoryId}/attributes?version=2`);
  if (!res.ok) throw new Error(await hbError(res));
  const j = (await res.json()) as { data?: any };
  const d = j.data;
  // baseAttributes'ı HİÇ kullanma (temel alanlar); yalnız kategoriye özel attributes.
  const rawCat: any[] = Array.isArray(d) ? d : [...(d?.attributes ?? []), ...(d?.categoryAttributes ?? [])];
  const attrs: HbAttribute[] = rawCat.map((a) => {
    const id = String(a.id ?? a.attributeId ?? a.name ?? "");
    const name = String(a.name ?? id);
    const isEnum = String(a.type ?? "").toLowerCase() === "enum";
    return {
      id,
      name,
      mandatory: !!(a.mandatory ?? a.required),
      isEnum,
      multiValue: !!(a.multiValue ?? a.multivalue),
      variant: isVariantId(id) || !!(a.variant ?? a.variantable),
      isImage: isImageAttr(id, name),
      values: [],
    };
  }).filter((a) => a.id && !isBaseField(a.id, a.name)); // yalnız gerçek kategori nitelikleri kalsın
  // Enum niteliklerin değerlerini paralel çek.
  await Promise.all(attrs.filter((a) => a.isEnum).map(async (a) => {
    try {
      const vr = await hbRequest(c, "mpop", `/product/api/categories/${categoryId}/attribute/${encodeURIComponent(a.id)}/values?version=5&page=0&size=1000`);
      if (!vr.ok) return;
      const vj = (await vr.json()) as { data?: any };
      const vd = vj.data;
      const vals: any[] = Array.isArray(vd) ? vd : (vd?.values ?? vd?.data ?? []);
      a.values = vals.map((v) => ({ id: String(v.id ?? v.value ?? ""), value: String(v.value ?? v.name ?? "") })).filter((v) => v.value);
    } catch { /* değer çekilemedi → serbest metin olarak girilir */ }
  }));
  attrs.sort((x, y) => (Number(y.variant) - Number(x.variant)) || (Number(y.mandatory) - Number(x.mandatory)) || x.name.localeCompare(y.name, "tr"));
  return attrs;
}

export interface HbProductInput {
  categoryId: number;
  merchantSku: string;
  barcode: string;
  productName: string;
  description: string;
  brand: string;         // Marka — STRING
  vatRate: number;       // tax_vat_rate
  desi: number;          // kg
  warrantyMonths: number;// GarantiSuresi
  price: number;         // KDV dahil satış fiyatı (virgüllü gönderilir)
  stock: number;
  images: string[];
  variantGroupId: string;
  attributes: { name: string; value: string }[]; // isim-anahtarlı (enum değeri string ya da serbest metin)
}

/** HB ürün import gövdesini (dokümandaki Türkçe modele göre) kurar. */
export function buildHbImportBody(c: ChannelCredentials, input: HbProductInput): any[] {
  const at: Record<string, unknown> = {
    merchantSku: input.merchantSku.toLocaleUpperCase("tr").replace(/\s+/g, ""),
    VaryantGroupID: input.variantGroupId || input.barcode || input.merchantSku,
    Barcode: input.barcode,
    UrunAdi: input.productName.slice(0, 200),
    UrunAciklamasi: input.description,
    Marka: input.brand,
    GarantiSuresi: input.warrantyMonths || 0,
    kg: String(input.desi || 1),
    tax_vat_rate: String(input.vatRate || 0),
    price: input.price.toFixed(2).replace(".", ","),
    stock: String(Math.max(0, Math.round(input.stock))),
  };
  input.images.filter(Boolean).slice(0, 10).forEach((url, i) => { at[`Image${i + 1}`] = url; });
  for (const a of input.attributes) if (a.name && a.value) at[a.name] = a.value;
  return [{ categoryId: input.categoryId, merchant: hbMerchantId(c), attributes: at }];
}

/** Ürün Bilgisi Gönderme: multipart form-data .json dosyası → trackingId. */
export async function hbImportProduct(c: ChannelCredentials, input: HbProductInput): Promise<{ ok: boolean; trackingId?: string; error?: string }> {
  try {
    const body = buildHbImportBody(c, input);
    const fd = new FormData();
    fd.append("file", new Blob([JSON.stringify(body)], { type: "application/json" }), "integrator.json");
    const res = await hbRequest(c, "mpop", "/product/api/products/import?version=1", { method: "POST", body: fd });
    if (!res.ok) return { ok: false, error: await hbError(res) };
    const j = (await res.json().catch(() => ({}))) as any;
    const tid = j?.data?.trackingId ?? j?.trackingId ?? (Array.isArray(j?.data) ? j.data[0]?.trackingId : undefined);
    return { ok: true, trackingId: tid ? String(tid) : undefined };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Hızlı Ürün Yükleme (HB kataloğunda barkodu olanları mapping'siz ekler) → trackingId. */
export async function hbFastListing(c: ChannelCredentials, item: { merchantSku: string; productName: string; barcode?: string; hbSku?: string; stock?: number; price?: number }): Promise<{ ok: boolean; trackingId?: string; error?: string }> {
  try {
    const body = [{
      merchant: hbMerchantId(c),
      merchantSku: item.merchantSku.toLocaleUpperCase("tr").replace(/\s+/g, ""),
      productName: item.productName,
      ...(item.barcode ? { barcode: item.barcode } : {}),
      ...(item.hbSku ? { hbSku: item.hbSku } : {}),
      ...(item.stock != null ? { stock: String(item.stock) } : {}),
      ...(item.price != null ? { price: item.price.toFixed(2).replace(".", ",") } : {}),
    }];
    const res = await hbRequest(c, "mpop", "/product/api/products/fastlisting", { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, error: await hbError(res) };
    const j = (await res.json().catch(() => ({}))) as any;
    const tid = j?.data?.trackingId ?? j?.trackingId;
    return { ok: true, trackingId: tid ? String(tid) : undefined };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
