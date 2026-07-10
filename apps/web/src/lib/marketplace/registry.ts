// Pazaryeri kayıt defteri — YENİ PAZARYERİ EKLEME REÇETESİ:
// 1) packages/db channel_type enum'a + MARKETPLACE_TYPES'a değeri ekle (migration),
// 2) lib/marketplace/<sağlayıcı>/adapter.ts yaz (MarketplaceAdapter'ı uygula),
// 3) aşağıdaki ADAPTERS map'ine ekle + PROVIDERS kartını available:true yap. Çekirdek değişmez.
import type { MarketplaceAdapter } from "./types";
import { trendyolAdapter } from "./trendyol/adapter";
import { hepsiburadaAdapter } from "./hepsiburada/adapter";
import { n11Adapter } from "./n11/adapter";

export const MARKETPLACE_ADAPTERS: Record<string, MarketplaceAdapter> = {
  trendyol: trendyolAdapter,
  hepsiburada: hepsiburadaAdapter,
  n11: n11Adapter,
};

export function isMarketplace(type: string): boolean {
  return type in MARKETPLACE_ADAPTERS;
}

export function getMarketplaceAdapter(type: string): MarketplaceAdapter {
  const a = MARKETPLACE_ADAPTERS[type];
  if (!a) throw new Error(`Pazaryeri adaptörü bulunamadı: ${type}`);
  return a;
}

/** Bağlama formu için sağlayıcıya özgü kimlik alanı etiketleri/yardımı. */
export interface MpProviderMeta {
  key: string; label: string; available: boolean; description: string;
  /** Kimlik alan etiketleri (ChannelCredentials → sellerId/consumerKey/consumerSecret). */
  sellerIdLabel: string; sellerIdRequired: boolean;
  apiKeyLabel: string; apiSecretLabel: string;
  /** false → sağlayıcının tek gizli anahtarı vardır (yalnız "secret" alanı gösterilir; ör. Hepsiburada Servis Anahtarı). */
  apiKeyRequired?: boolean;
  testModeLabel: string; testModeHelp: string;
  connectHint: string; // bağlama sayfası açıklaması
}

/** /marketplaces sayfasındaki sağlayıcı kartları (available=false → "Yakında"). */
export const MARKETPLACE_PROVIDERS: MpProviderMeta[] = [
  {
    key: "trendyol", label: "Trendyol", available: true,
    description: "Türkiye'nin en büyük pazaryeri. Ürün açma, fiyat/stok senkronu ve sipariş takibi.",
    sellerIdLabel: "Satıcı ID (Cari ID)", sellerIdRequired: true,
    apiKeyLabel: "API Key", apiSecretLabel: "API Secret",
    testModeLabel: "Stage (Test) Ortamı", testModeHelp: "Açıkken stage API'sine bağlanır (stageapigw.trendyol.com). Gerçek mağaza için kapalı bırakın.",
    connectHint: "API bilgilerinizi Trendyol Partner panelindeki Hesap Bilgilerim → Entegrasyon Bilgileri bölümünden alın.",
  },
  {
    key: "hepsiburada", label: "Hepsiburada", available: true,
    description: "Ürün açma, fiyat/stok senkronu ve sipariş takibi.",
    // Basic auth: username=Mağaza ID, password=Secret Key. User-Agent=Developer Username (ör. firma_dev).
    sellerIdLabel: "Mağaza ID (Merchant ID)", sellerIdRequired: true,
    apiKeyLabel: "User-Agent (Geliştirici Kullanıcı Adı · ör. liderkirtasiye_dev)", apiSecretLabel: "Secret Key (Şifre)",
    testModeLabel: "SIT (Test) Ortamı", testModeHelp: "Açıkken Hepsiburada SIT ortamına bağlanır (…-sit.hepsiburada.com). Gerçek mağaza için kapalı bırakın.",
    connectHint: "Hepsiburada 3 bilgi verir: (1) Mağaza ID = Merchant ID, (2) User-Agent = geliştirici kullanıcı adı (ör. liderkirtasiye_dev — Mağaza ID DEĞİL!), (3) Secret Key = şifre. Üçünü de ilgili alanlara girin.",
  },
  {
    key: "n11", label: "N11", available: true,
    description: "Ürün açma, fiyat/stok senkronu ve sipariş takibi.",
    sellerIdLabel: "Mağaza ID (opsiyonel)", sellerIdRequired: false,
    apiKeyLabel: "App Key", apiSecretLabel: "App Secret",
    testModeLabel: "Test Ortamı", testModeHelp: "n11 REST API tek ortam kullanır; test hesabı varsa açık bırakın (işlevsel fark yaratmaz).",
    connectHint: "App Key / App Secret bilgilerinizi n11 satıcı panelindeki Mağaza → API Erişim/Entegrasyon bölümünden alın. Not: Ürün açarken n11 panelinizde tanımlı bir Teslimat Şablonu adı gerekir (Hesabım > Teslimat Bilgilerim).",
  },
  { key: "amazon", label: "Amazon", available: false, description: "Yakında — adaptör altyapısı hazır.",
    sellerIdLabel: "Satıcı ID", sellerIdRequired: true, apiKeyLabel: "API Key", apiSecretLabel: "API Secret",
    testModeLabel: "Test Ortamı", testModeHelp: "", connectHint: "" },
];

export function getProviderMeta(key: string): MpProviderMeta | undefined {
  return MARKETPLACE_PROVIDERS.find((p) => p.key === key);
}
