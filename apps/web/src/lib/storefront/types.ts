// AI Niş Mağaza Kurucu — paylaşılan tipler (AI planı + tasarım + üretim girdileri).
// Bu modül SAF (yalnız tip + veri); hem AI üretim modülü hem Elementor/HTML üreticileri kullanır.
import type { StoreThemeChoice } from "./theme";

/** Marka kiti renkleri (plugin /settings brand_kit ile aynı). */
export interface KitColors {
  accent: string; // vurgu (CTA, fiyat)
  primary: string; // birincil marka rengi (üst şerit, başlıklar)
  bg: string; // arka plan
  text: string; // metin
}

/** Ürün kartı tasarım deseni — grid/carousel/kategori HER YERE aynı uygulanır (tema CSS değişkenleri).
 *  preset = hazır başlangıç; imageFit/align/button = deseni ezen ince ayarlar. */
export interface StoreCard {
  preset: "bordered" | "shadow" | "minimal" | "boxed";
  imageFit: "contain" | "cover"; // görsel: içe sığdır (kırpmaz) / doldur (kırpar)
  align: "left" | "center" | "right";      // metin hizası
  button: "always" | "hover";    // sepete-ekle butonu: hep görünür / hover'da beliren
}

/** Ürün kartı varsayılanı = mevcut görünüm (çerçeveli/contain/sol/hep-görünür) → hiçbir mağaza bozulmaz. */
export const DEFAULT_CARD: StoreCard = { preset: "bordered", imageFit: "contain", align: "left", button: "always" };

/**
 * Adet-paketi widget'ı görünüm ayarı (site-geneli; plugin /settings `bundle_style`).
 * show* = fiyat alanlarının görünürlüğü (varsayılan hepsi açık). Renkler HEX ("" = varsayılan/palet).
 * Renkler eklenti tarafında `.vst-bundle` üzerinde CSS değişkeni (--vb-*) olarak yayılır; boş olan var()
 * fallback'iyle mevcut görünüme döner → geriye dönük uyumlu.
 */
export interface BundleStyle {
  showUnit: boolean;    // birim fiyat ("X ₺ / adet")
  showSave: boolean;    // kazanç ("X ₺ kazanç")
  showPct: boolean;     // "%X indirim" rozeti
  showCompare: boolean; // eski (üstü çizili) fiyat
  showBadge: boolean;   // rozet ("En Popüler")
  cardBg: string;       // kart arka planı
  cardBorder: string;   // kart çerçevesi
  selBg: string;        // seçili kart arka planı
  selBorder: string;    // seçili kart çerçevesi (varsayılan = vurgu)
  heading: string;      // başlık yazısı
  qty: string;          // adet yazısı
  price: string;        // paket fiyatı (varsayılan = vurgu)
  unit: string;         // birim fiyat yazısı
  save: string;         // kazanç yazısı
  compare: string;      // eski fiyat yazısı
  badgeBg: string;      // rozet zemini (varsayılan = vurgu)
  badgeText: string;    // rozet yazısı
  pctBg: string;        // indirim rozeti zemini
  pctText: string;      // indirim rozeti yazısı
  headingAlign: "left" | "center" | "right"; // başlık hizası
  marginTop: number; marginRight: number; marginBottom: number; marginLeft: number; // widget dış boşluk (px)
  padTop: number; padRight: number; padBottom: number; padLeft: number;             // kademe iç boşluk (px)
}

/** Adet-paketi görünüm varsayılanı = tüm alanlar açık + tüm renkler boş + boşluklar mevcut CSS ile aynı. */
export const DEFAULT_BUNDLE_STYLE: BundleStyle = {
  showUnit: true, showSave: true, showPct: true, showCompare: true, showBadge: true,
  cardBg: "", cardBorder: "", selBg: "", selBorder: "", heading: "", qty: "", price: "",
  unit: "", save: "", compare: "", badgeBg: "", badgeText: "", pctBg: "", pctText: "",
  headingAlign: "center",
  marginTop: 18, marginRight: 0, marginBottom: 18, marginLeft: 0,
  padTop: 14, padRight: 16, padBottom: 14, padLeft: 16,
};

/**
 * "Yetkili Satıcı" kartı — SİTE-BAZLI görünüm ayarı (plugin /settings `authorized_seller`).
 * Marka→belge eşlemesinin kendisi tenant-geneldir (pivoxml'de yönetilir, `authorized_sellers`
 * listesi olarak push edilir); bu tip yalnız o SİTEDEKİ gösterimi kontrol eder — Adet-Paketi
 * `bundle_style` gibi kanal başına ayrı push edilir → "X kanalda göster, Y'de gizle".
 */
export interface AuthSellerStyle {
  show: boolean;     // kartı bu sitede göster
  auto: boolean;     // ürün detayına otomatik ekle (false = yalnız [velocity_yetkili_satici] kısa koduyla)
  showDoc: boolean;  // belge yüklüyse "yetki belgesini görüntüle" popup bağlantısını göster
  heading: string;   // kart başlığı ("" = varsayılan "Yetkili Satıcı")
  docLabel: string;  // belge bağlantı metni ("" = varsayılan)
}

/** Yetkili Satıcı kartı varsayılanı = açık + otomatik + belge görüntüleme açık (metinler eklenti varsayılanı). */
export const DEFAULT_AUTH_SELLER_STYLE: AuthSellerStyle = { show: true, auto: true, showDoc: true, heading: "", docLabel: "" };

/** WhatsApp Destek Hattı (site-bazlı; plugin /settings `whatsapp`). Yüzen buton + ürün-detay kartı + shortcode. */
export interface WhatsappCfg {
  enabled: boolean;      // özellik açık mı
  float: boolean;        // yüzen (fixed) WhatsApp butonu göster
  card: boolean;         // ürün detayında yeşil "WhatsApp ile Soru Sor" kartı göster
  number: string;        // telefon (0/5.. ya da 90.. — eklenti normalize eder)
  message: string;       // hazır mesaj metni
  label: string;         // buton/erişilebilirlik etiketi ("" = "WhatsApp Destek")
  cardHeading: string;   // kart başlığı ("" = "WhatsApp ile Soru Sor")
  cardText: string;      // kart metni ("" = varsayılan)
}
export const DEFAULT_WHATSAPP: WhatsappCfg = { enabled: false, float: true, card: true, number: "", message: "", label: "", cardHeading: "", cardText: "" };

/** Mağaza tasarımı: renk + tipografi + şablon karakteri. AI üretir, kullanıcı düzenler, üretici uygular. */
export interface StoreDesign extends KitColors {
  headingFont: string; // ör. "Poppins"
  bodyFont: string; // ör. "Inter"
  template: "modern" | "minimal" | "bold";
  logoUrl?: string; // WP medya URL'i (header + site kimliği)
  logoMediaId?: number;
  faviconUrl?: string; // WP medya URL'i (tarayıcı sekme ikonu — site_icon)
  faviconMediaId?: number;
  card?: StoreCard; // ürün kartı tasarım deseni (yoksa DEFAULT_CARD)
}

/** Menü öğesi (header/footer). slug = site sayfası; url = serbest bağlantı. */
export interface MenuItem {
  title: string;
  slug?: string;
  url?: string;
}

/** Header yapılandırması. */
export interface StoreHeader {
  sticky: boolean;
  showSearch: boolean;
  /** Ürün karşılaştırma (header ikonu + ürün sayfası düğmesi + tablo). Tanımsız = açık. */
  showCompare?: boolean;
  menu: MenuItem[];
  catsLabel?: string; // kategori butonu metni (varsayılan "Tüm Kategoriler")
  searchPlaceholder?: string; // arama kutusu placeholder (varsayılan "Ürünleri ara")
}

/** Footer yapılandırması. */
export interface StoreFooter {
  about: string;
  links: MenuItem[];
  social: { type: "instagram" | "facebook" | "x" | "youtube" | "tiktok" | "whatsapp"; url: string }[];
  copyright: string;
  hours?: string; // çalışma saatleri (footer iletişim + İletişim sayfası). Boşsa dile göre sabit varsayılan.
}

/** WooCommerce teknik ayarları (wizard'da düzenlenir → /store-setup'a gider). */
export interface StoreWcSettings {
  currency: string; // TRY
  taxIncluded: boolean; // fiyatlara KDV dahil
  flatShipping: string; // sabit kargo ₺ ("" = yok)
  freeShippingMin: string; // ücretsiz kargo eşiği ₺ ("" = yok)
  comingSoon: boolean; // "Çok Yakında" modu (kur sonrası kapalı olmalı)
  /** Site dili (WP locale, ör. tr_TR). Eklenti çeviri paketini indirir → WooCommerce metinleri
   *  ("Sepete ekle", "stokta") bu dilde çıkar. Boş/tanımsız = dokunma. */
  language?: string;
  /** Kategori/mağaza sayfasında sayfa başına ürün (1–96). Boş/tanımsız = tema/WC varsayılanı (12). */
  productsPerPage?: number;
  /** Mağaza (kategori) sayfası filtreleri — tema ≥1.9.0. ajax: sayfa yenilemeden filtre/sıralama/sayfalama (varsayılan açık);
   *  stock/price/attributes: kenar çubuğuna ek filtre grupları (varsayılan kapalı = yalnız kategoriler). */
  shopFilters?: { ajax?: boolean; stock?: boolean; price?: boolean; attributes?: boolean };
  /** Yayınlanan ürünlere otomatik "Çok Al Az Öde" adet paketi uygula (kâr-maksimum kademeler; eklenti ≥0.10). */
  autoBundle?: boolean;
  /** Google Merchant "yanlış beyan" uyumu — sitedeki tüm kargo/iade vaatleri BU değerlerden üretilir (merchantFacts.ts). */
  handlingDays?: number; // sipariş en geç kaç iş gününde kargoya verilir (0 = aynı iş günü)
  transitDays?: string; // kargo taşıma süresi, ör. "1-3" (iş günü)
  returnDays?: number; // iade/cayma süresi, teslimattan itibaren (TR: en az 14)
  returnShippingPayer?: "seller" | "buyer"; // iade kargo bedelini kim öder
}

/** Kurulabilir site dilleri — WP locale kodları. */
export const STORE_LANGUAGES: { value: string; label: string }[] = [
  { value: "tr_TR", label: "Türkçe" },
  { value: "en_US", label: "English" },
  { value: "de_DE", label: "Deutsch" },
  { value: "fr_FR", label: "Français" },
  { value: "es_ES", label: "Español" },
  { value: "it_IT", label: "Italiano" },
  { value: "pt_PT", label: "Português" },
  { value: "nl_NL", label: "Nederlands" },
  { value: "pl_PL", label: "Polski" },
  { value: "ar", label: "العربية" },
  { value: "ru_RU", label: "Русский" },
  { value: "uk", label: "Українська" },
  { value: "fa_IR", label: "فارسی" },
  { value: "az", label: "Azərbaycanca" },
  { value: "el", label: "Ελληνικά" },
  { value: "ro_RO", label: "Română" },
  { value: "bg_BG", label: "Български" },
  { value: "sr_RS", label: "Српски" },
  { value: "he_IL", label: "עברית" },
  { value: "hi_IN", label: "हिन्दी" },
  { value: "id_ID", label: "Bahasa Indonesia" },
  { value: "zh_CN", label: "中文 (简体)" },
  { value: "ja", label: "日本語" },
  { value: "ko_KR", label: "한국어" },
];

/** Mağaza para birimleri (WooCommerce kodları). */
export const STORE_CURRENCIES: { value: string; label: string }[] = [
  { value: "TRY", label: "₺ Türk Lirası (TRY)" },
  { value: "USD", label: "$ ABD Doları (USD)" },
  { value: "EUR", label: "€ Euro (EUR)" },
  { value: "GBP", label: "£ İngiliz Sterlini (GBP)" },
  { value: "RUB", label: "₽ Rus Rublesi (RUB)" },
  { value: "SAR", label: "﷼ Suudi Riyali (SAR)" },
  { value: "AED", label: "د.إ BAE Dirhemi (AED)" },
  { value: "AZN", label: "₼ Azerbaycan Manatı (AZN)" },
  { value: "UAH", label: "₴ Ukrayna Grivnası (UAH)" },
  { value: "CNY", label: "¥ Çin Yuanı (CNY)" },
  { value: "JPY", label: "¥ Japon Yeni (JPY)" },
  { value: "CHF", label: "Fr İsviçre Frangı (CHF)" },
];

/** Tek bir avantaj/USP (ücretsiz kargo, güvenli ödeme, ...). */
export interface StoreUsp {
  icon: string; // Elementor Font-Awesome sınıfı, ör. "fas fa-truck"
  title: string;
  text: string;
}

/**
 * Ana sayfa promo bannerı (3'lü hero şeridi). Görsel + kategori linki + "Ürünleri İncele" butonu.
 * textMode: "overlay" = başlık/alt-metin HTML olarak görselin ÜSTÜNE bindirilir (sonradan düzenlenebilir,
 * keskin kalır, çok dilli); "embed" = metin AI ile görselin İÇİNE çizilmiş, üstüne yazı basılmaz.
 */
export interface PromoBanner {
  image?: string; // WP medya URL'i (arka plan)
  imageMediaId?: number;
  textMode: "overlay" | "embed";
  heading: string;
  sub: string;
  ctaText: string;
  ctaUrl: string; // kategori linki (ör. /kategori/bantlar — WC category_base 'kategori') veya tam URL
}

/** Ana sayfa blokları — sürükle-sırala + aç-kapa (store-builder Ana Sayfa Düzeni). */
export type HomeBlockKey = "hero" | "usp" | "promo" | "category" | "products" | "about" | "faq" | "cta";
export interface HomeBlockRow {
  key: HomeBlockKey;
  enabled: boolean;
}

/** Ana sayfadaki bir ürün bloğu — WooCommerce shortcode ile render edilir (Pro widget gerekmez). */
export interface StoreProductBlock {
  heading: string;
  shortcode: string; // ör. [products limit="8" columns="4" orderby="popularity"]
  /** Opsiyonel: ana sayfa carousel'inde bu bloğu belirli ürün id'leriyle doldur (source="ids"). */
  productIds?: string[];
}

/** İletişim / kurumsal bilgiler — yasal sayfalarda + iletişim sayfasında kullanılır. */
export interface StoreCompany {
  legalName: string; // ünvan (yasal metinlerde)
  email: string;
  phone?: string;
  whatsapp?: string; // WhatsApp destek numarası (iletişim + ürün paylaşımı)
  address?: string;
  city?: string;
  mapQuery?: string; // Google Haritalar için adres/işletme adı (iframe embed)
  mersis?: string; // MERSİS no (varsa)
  taxOffice?: string; // Vergi dairesi (sözleşme)
  taxNumber?: string; // Vergi no (sözleşme)
  callCenter?: string; // Çağrı merkezi (sözleşme; boşsa telefon)
  returnCargo?: string; // İade halinde kullanılabilecek kargo firmaları (sözleşme)
}

/** AI'ın ürettiği mağaza içerik planı (dile bağlı, TR). */
export interface StorePlan {
  storeName: string;
  tagline: string;
  niche: string;
  hero: {
    heading: string;
    sub: string;
    ctaText: string;
    ctaUrl: string;
    image?: string; // WP medya URL'i (hero arka planı — tek görsel)
    imageMediaId?: number;
    overlay?: number; // 0-80: görsel üstünde koyu perde (metin okunurluğu)
    /** 2+ görsel varsa hero SLIDER olur (velocity-slider widget); metin/buton tüm slaytlarda ortak. */
    images?: { url: string; mediaId?: number }[];
  };
  usps: StoreUsp[];
  /** Ana sayfa 3'lü promo banner şeridi (hero altında; ekran görüntüsündeki gibi). Opsiyonel. */
  promoBanners?: PromoBanner[];
  productBlocks: StoreProductBlock[];
  /** Ana sayfa blok düzeni: sıralı + aç-kapa. Boşsa varsayılan sıra/hepsi açık (geri uyumlu). */
  homepageLayout?: HomeBlockRow[];
  categoryBand?: { heading: string; text: string; ctaText: string; ctaUrl: string };
  about: { heading: string; body: string }; // hem ana sayfada özet hem Hakkımızda sayfası
  cta: { heading: string; text: string; ctaText: string; ctaUrl: string };
  faq?: { q: string; a: string }[];
}

/** Ürünler adımı: "Yayınlanan Ürünler" gridi gibi detaylı filtre sorgusu. */
export interface WizardProductQuery {
  search?: string;
  status?: "all" | "sold" | "pending"; // Yayında / İşlem Bekleyen / Tümü
  supplierId?: string; brand?: string; category?: string; unit?: string; vat?: string; currency?: string;
  priceMin?: number; priceMax?: number; stockMin?: number; stockMax?: number;
  page?: number;
}
export interface WizardProduct { id: string; name: string; sku: string; image: string; category: string; price: string; published: boolean }

/** Canlı kurulum adımları (hangi işler yapılsın). */
export interface BuildOptions {
  provision: boolean; // Elementor + ProElements + tema kur
  /** Hangi tema kurulsun: kendi temamız (varsayılan) veya Astra. Bkz. lib/storefront/theme.ts */
  theme?: StoreThemeChoice;
  setupStore: boolean; // TR ayarları + kargo
  publishProducts: boolean; // havuzdan ürün yayınla
  createPages: boolean; // ana sayfa + yasal + menü
  /** true ise yasal sayfalar AI YERİNE statik şablonla üretilir (AI kredisi yakmaz — demo kurulumu). */
  skipAiLegal?: boolean;
  /** Kurulum SONRASI yeniden uygulama: "pages" fazında yalnız bu parçalar (boş/tanımsız = hepsi). */
  onlyParts?: ("home" | "collections" | "tracking")[];
  /** Sitede ELLE düzenlenmiş Elementor sayfasını ezme (eklenti 409 döner); forceOverwrite ile yine de yaz. */
  pageGuard?: boolean;
  forceOverwrite?: boolean;
}
/** Kurulum sırasında tek bir adımın sonucu (canlı ilerleme paneli için). */
export interface BuildStep {
  step: string;
  ok: boolean;
  /** Başarılı ama dikkat ister (ör. 0 ürün yayınlandı, kategorilerin bir kısmı oluşmadı) → sarı uyarı. */
  warn?: boolean;
  detail?: string;
  phase?: BuildPhase; // hangi faza ait (faz-tekrarında o fazın eski adımlarını temizlemek için)
}

/** Kurulum fazları — istemci her fazı ayrı (kısa) istekle çağırır (nginx 504'ünü önlemek için). */
export type BuildPhase = "provision" | "store" | "products" | "legal" | "pages" | "menus";

/** Kurucunun tam çıktısı: tasarım + plan + şirket + ürün seçim kriteri + header/footer/wc. */
export interface StoreBlueprint {
  design: StoreDesign;
  plan: StorePlan;
  company: StoreCompany;
  /** Ürün seçimi: AI kriteri (kategori/marka/arama) + kullanıcının elle seçtiği ürün id'leri. */
  productSelection: {
    categories: string[];
    brands: string[];
    keywords: string[];
    targetCount: number;
    selectedIds?: string[]; // kullanıcı elle seçtiyse bunlar yayınlanır (kriter yerine)
    catById?: Record<string, string>; // seçili ürün id → kategori (kalıcı; otomatik kategori tespiti)
  };
  header?: StoreHeader;
  footer?: StoreFooter;
  wc?: StoreWcSettings;
  /** Site dili (WP locale, ör. tr_TR). AI içerik üretimi + yasal/kurumsal sayfalar + tema bunu kullanır.
   *  wc.language ile aynı tutulur; blueprint kök seviyesinde de bulunur ki üreticiler kolay okusun. */
  language?: string;
  /** Kategori ağacı (kullanıcı düzenler): hiyerarşik product_cat'ler + ürün atamaları.
   *  Boşsa productSelection.catById'deki otomatik (düz) kategoriler kullanılır (geri uyumlu). */
  categoryTree?: CategoryTree;
  /** Site-bazı özel CSS — mağazanın wp_head'ine enjekte edilir (satıcı ince ayar müdahalesi). */
  customCss?: string;
  /** SMTP e-posta gönderimi (WooCommerce sipariş/üyelik + iletişim formu mailleri güvenilir gitsin). */
  smtp?: StoreSmtp;
  /** Vitrin görünüm ayarları (sepet/checkout SKU/açıklama/görsel/adet + sepet altı öne çıkan ürünler). */
  display?: StoreDisplay;
}

/** Vitrin görünüm ayarları — sepet/checkout SKU/açıklama/görsel/adet + sepet altı öne çıkan ürünler. */
export interface StoreDisplay {
  cartPromo: boolean;
  cartPromoHeading: string;
  cartSku: boolean;
  cartDesc: boolean;
  checkoutQty: boolean;
  checkoutSku: boolean;
  checkoutImage: boolean;
}

/** SMTP e-posta ayarları — eklenti phpmailer_init ile tüm wp_mail'e uygular. Şifre yalnız kurulumda iletilir. */
export interface StoreSmtp {
  enabled: boolean;
  host: string;
  port: number;
  secure: "ssl" | "tls" | "none";
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
}

/** Kategori ağacı düğümü — düz liste + parentKey ile 2 seviyeli hiyerarşi. */
export interface CategoryNode {
  key: string;        // istemci-üretimi benzersiz kimlik (WP term id DEĞİL)
  name: string;
  parentKey?: string; // üst düğümün key'i (kök düğümde yok)
}

/** Düzenlenmiş kategori ağacı: düğümler + ürün→düğüm ataması. */
export interface CategoryTree {
  nodes: CategoryNode[];
  /** ürün MSC id → CategoryNode.key. Atanmamış ürünler otomatik kategoriye (catById) düşer. */
  assign: Record<string, string>;
}
