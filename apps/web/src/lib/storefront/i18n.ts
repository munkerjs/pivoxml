// Mağaza kurucu — UI etiketleri sözlüğü (sayfa başlıkları, menü, USP/CTA yedekleri, iletişim etiketleri).
// AI ÜRETİLEN metin bu dosyada DEĞİL (o storeBuilder'da AI ile dile göre yazılır); burada yalnız
// SABİT etiketler var. TR mevzuat sayfaları (mesafeli satış/KVKK/iade/çerez) bilinçli Türkçe kalır
// (Türk hukuku) → onların başlık/menü etiketleri de Türkçe (tutarlılık için ayrı tutulur).
//
// Desteklenen: tr + en tam. Diğer diller (de/fr/ru/ar) İngilizce'ye düşer (evrensel yedek) — böylece
// hiçbir dünya dilinde Türkçe metin sızmaz.

export interface UiStrings {
  faqHeading: string; productsHeading: string;
  // sayfa başlıkları
  pageShop: string;
  pageContact: string;
  pageTracking: string;
  catBest: string;
  catNew: string;
  catDeals: string;
  // koleksiyon sayfası giriş metinleri (başlık bandı altı)
  collBestIntro: string;
  collNewIntro: string;
  collDealsIntro: string;
  // ana menü etiketleri
  menuHome: string;
  menuBest: string;
  menuNew: string;
  menuDeals: string;
  menuShop: string;
  // üst şerit (dile duyarlı olanlar; TR-mevzuat linkleri ayrı — trLegal)
  topOrderTracking: string;
  topAbout: string;
  topContact: string;
  // USP / plan yedekleri (AI boş/geçersiz bırakırsa)
  uspFastShipTitle: string; uspFastShipText: string;
  uspSecurePayTitle: string; uspSecurePayText: string;
  uspEasyReturnTitle: string; uspEasyReturnText: string;
  ctaShopNow: string;
  blockBest: string; blockNew: string;
  aboutHeading: string;
  ctaHeading: string; ctaDiscover: string;
  // iletişim sayfası
  contactHeading: string;
  contactFormTitle: string;
  contactAddress: string; contactHours: string; contactPhone: string; contactEmail: string; contactSocial: string;
  formName: string; formEmail: string; formPhone: string; formSubject: string; formMessage: string; formConsent: string; formSubmit: string;
  hoursDefault: string;
}

const EN: UiStrings = {
  faqHeading: "Frequently Asked Questions", productsHeading: "Products",
  pageShop: "Shop", pageContact: "Contact", pageTracking: "Order Tracking",
  catBest: "Best Sellers", catNew: "New Arrivals", catDeals: "Deals",
  collBestIntro: "Our best-selling products.",
  collNewIntro: "The latest additions to our catalog — fresh picks just for you.",
  collDealsIntro: "Products currently on sale.",
  menuHome: "Home", menuBest: "Best Sellers", menuNew: "New Arrivals", menuDeals: "Deals", menuShop: "Shop",
  topOrderTracking: "Order Tracking", topAbout: "About Us", topContact: "Contact",
  uspFastShipTitle: "Shipping", uspFastShipText: "Shipping times shown at checkout",
  uspSecurePayTitle: "Secure Payment", uspSecurePayText: "Protected by 256-bit SSL",
  uspEasyReturnTitle: "Easy Returns", uspEasyReturnText: "14-day right of withdrawal",
  ctaShopNow: "Shop Now", blockBest: "Best Sellers", blockNew: "New Arrivals",
  aboutHeading: "About Us", ctaHeading: "Discover Our Products", ctaDiscover: "Discover",
  contactHeading: "Get in Touch", contactFormTitle: "Contact Form",
  contactAddress: "Address", contactHours: "Business Hours", contactPhone: "Phone", contactEmail: "Email", contactSocial: "Social Media",
  formName: "Full Name", formEmail: "Email", formPhone: "Phone", formSubject: "Subject", formMessage: "Message",
  formConsent: "I have read and accept the privacy policy.", formSubmit: "Send",
  hoursDefault: "Mon–Fri 09:00–18:00, Sat 09:00–14:00",
};

const TR: UiStrings = {
  faqHeading: "Sık Sorulan Sorular", productsHeading: "Ürünler",
  pageShop: "Mağaza", pageContact: "İletişim", pageTracking: "Sipariş Takip",
  catBest: "Çok Satanlar", catNew: "Yeni Ürünler", catDeals: "Fırsat Ürünleri",
  collBestIntro: "En çok satan ürünlerimiz.",
  collNewIntro: "Kataloğumuza yeni eklenen ürünler — sizin için taze seçkiler.",
  collDealsIntro: "Şu anda indirimli fiyatla sunduğumuz ürünler.",
  menuHome: "Ana Sayfa", menuBest: "Çok Satanlar", menuNew: "Yeni Ürünler", menuDeals: "Fırsat Ürünleri", menuShop: "Mağaza",
  topOrderTracking: "Sipariş Takip", topAbout: "Hakkımızda", topContact: "İletişim",
  uspFastShipTitle: "Kargo", uspFastShipText: "Kargo süresi ve ücreti ödeme adımında görünür",
  uspSecurePayTitle: "Güvenli Ödeme", uspSecurePayText: "256-bit SSL ile korunur",
  uspEasyReturnTitle: "Kolay İade", uspEasyReturnText: "14 gün içinde cayma hakkı",
  ctaShopNow: "Alışverişe Başla", blockBest: "Çok Satanlar", blockNew: "Yeni Gelenler",
  aboutHeading: "Hakkımızda", ctaHeading: "Ürünlerimizi Keşfedin", ctaDiscover: "Keşfet",
  contactHeading: "Bize Ulaşın", contactFormTitle: "İletişim Formu",
  contactAddress: "Adres", contactHours: "Çalışma Saatleri", contactPhone: "Telefon", contactEmail: "E-posta", contactSocial: "Sosyal Medya",
  formName: "Ad Soyad", formEmail: "E-posta", formPhone: "Telefon", formSubject: "Konu", formMessage: "Mesajınız",
  formConsent: "Gizlilik politikasını okudum ve kabul ediyorum.", formSubmit: "Gönder",
  hoursDefault: "Pazartesi–Cuma 09:00–18:00, Cumartesi 09:00–14:00",
};

/** WP locale (tr_TR / en_US / de_DE …) → UI etiketleri. tr_* → Türkçe; diğer her dil → İngilizce. */
export function uiStrings(locale?: string): UiStrings {
  return (locale ?? "tr_TR").toLowerCase().startsWith("tr") ? TR : EN;
}

/** TR-mevzuat menü etiketleri — DİLDEN BAĞIMSIZ Türkçe (sayfalar Türk hukukuna dayanır, içerik de TR). */
export const TR_LEGAL_LABELS = {
  cancelRefund: "İptal ve İade Koşulları",
  paymentDelivery: "Ödeme ve Teslimat",
  cookiePolicy: "Çerez Politikası",
  distanceSales: "Mesafeli Satış Sözleşmesi",
  privacy: "Gizlilik Politikası (KVKK)",
} as const;
