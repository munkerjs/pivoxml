// Kargo adaptör kayıt defteri — YENİ FİRMA EKLEME REÇETESİ:
// 1) lib/shipping-carriers/<firma>.ts yaz (CarrierAdapter uygula),
// 2) SHIPPING_ADAPTERS map'ine + SHIPPING_PROVIDERS meta'sına ekle. Çekirdek değişmez.
import type { CarrierAdapter, ShippingProviderMeta } from "./types";
import { manualAdapter } from "./manual";
import { mngAdapter } from "./mng";
import { hepsijetAdapter } from "./hepsijet";
import { arasAdapter } from "./aras";
import { yurticiAdapter } from "./yurtici";

export const SHIPPING_ADAPTERS: Record<string, CarrierAdapter> = {
  manual: manualAdapter,
  mng: mngAdapter,
  hepsijet: hepsijetAdapter,
  aras: arasAdapter,
  yurtici: yurticiAdapter,
};

export function getCarrierAdapter(type: string): CarrierAdapter {
  const a = SHIPPING_ADAPTERS[type];
  if (!a) throw new Error(`Kargo adaptörü bulunamadı: ${type}`);
  return a;
}

/** Config formu + seçim için sağlayıcı meta bilgisi (kimlik alan etiketleri dahil). */
export const SHIPPING_PROVIDERS: ShippingProviderMeta[] = [
  { key: "manual", label: "Manuel (API'siz)", available: true, description: "Takip no'yu elle gir; sistem Code128 etiket üretir. Entegrasyon gerektirmez.", credFields: [] },
  { key: "mng", label: "MNG Kargo", available: true, description: "REST API — müşteri no + client id/secret + şifre.", credFields: [
    { key: "clientId", label: "Client ID" }, { key: "clientSecret", label: "Client Secret", secret: true },
    { key: "customerNumber", label: "Müşteri No" }, { key: "password", label: "API Şifre", secret: true },
  ] },
  { key: "hepsijet", label: "Hepsijet", available: true, description: "REST API — API anahtarı.", credFields: [
    { key: "apiKey", label: "API Key", secret: true },
  ] },
  { key: "aras", label: "Aras Kargo", available: true, description: "SOAP servis — kullanıcı/şifre + müşteri kodu.", credFields: [
    { key: "username", label: "Kullanıcı Adı" }, { key: "password", label: "Şifre", secret: true }, { key: "customerCode", label: "Müşteri Kodu" },
  ] },
  { key: "yurtici", label: "Yurtiçi Kargo", available: true, description: "SOAP servis (KOPS) — WS kullanıcı/şifre.", credFields: [
    { key: "username", label: "WS Kullanıcı" }, { key: "password", label: "WS Şifre", secret: true },
  ] },
];

export function providerMeta(key: string): ShippingProviderMeta | undefined {
  return SHIPPING_PROVIDERS.find((p) => p.key === key);
}
