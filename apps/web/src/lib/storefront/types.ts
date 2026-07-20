// AI Niş Mağaza Kurucu — paylaşılan tipler (AI planı + tasarım + üretim girdileri).
// Bu modül SAF (yalnız tip + veri); hem AI üretim modülü hem Elementor/HTML üreticileri kullanır.

/** Marka kiti renkleri (plugin /settings brand_kit ile aynı). */
export interface KitColors {
  accent: string; // vurgu (CTA, fiyat)
  primary: string; // birincil marka rengi (üst şerit, başlıklar)
  bg: string; // arka plan
  text: string; // metin
}

/** Mağaza tasarımı: renk + tipografi + şablon karakteri. AI üretir, üretici uygular. */
export interface StoreDesign extends KitColors {
  headingFont: string; // ör. "Poppins"
  bodyFont: string; // ör. "Inter"
  template: "modern" | "minimal" | "bold";
}

/** Tek bir avantaj/USP (ücretsiz kargo, güvenli ödeme, ...). */
export interface StoreUsp {
  icon: string; // Elementor Font-Awesome sınıfı, ör. "fas fa-truck"
  title: string;
  text: string;
}

/** Ana sayfadaki bir ürün bloğu — WooCommerce shortcode ile render edilir (Pro widget gerekmez). */
export interface StoreProductBlock {
  heading: string;
  shortcode: string; // ör. [products limit="8" columns="4" orderby="popularity"]
}

/** İletişim / kurumsal bilgiler — yasal sayfalarda + iletişim sayfasında kullanılır. */
export interface StoreCompany {
  legalName: string; // ünvan (yasal metinlerde)
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  mersis?: string; // MERSİS no (varsa)
}

/** AI'ın ürettiği mağaza içerik planı (dile bağlı, TR). */
export interface StorePlan {
  storeName: string;
  tagline: string;
  niche: string;
  hero: { heading: string; sub: string; ctaText: string; ctaUrl: string };
  usps: StoreUsp[];
  productBlocks: StoreProductBlock[];
  categoryBand?: { heading: string; text: string; ctaText: string; ctaUrl: string };
  about: { heading: string; body: string }; // hem ana sayfada özet hem Hakkımızda sayfası
  cta: { heading: string; text: string; ctaText: string; ctaUrl: string };
  faq?: { q: string; a: string }[];
}

/** Canlı kurulum adımları (hangi işler yapılsın). */
export interface BuildOptions {
  provision: boolean; // Elementor + ProElements + Astra kur
  setupStore: boolean; // TR ayarları + kargo
  publishProducts: boolean; // havuzdan ürün yayınla
  createPages: boolean; // ana sayfa + yasal + menü
}
/** Kurulum sırasında tek bir adımın sonucu (canlı ilerleme paneli için). */
export interface BuildStep {
  step: string;
  ok: boolean;
  detail?: string;
}

/** Kurucunun tam çıktısı: tasarım + plan + şirket + ürün seçim kriteri. */
export interface StoreBlueprint {
  design: StoreDesign;
  plan: StorePlan;
  company: StoreCompany;
  /** AI'ın önerdiği ürün seçim kriteri (havuzdan hangi ürünler) — kategori/marka/arama. */
  productSelection: {
    categories: string[];
    brands: string[];
    keywords: string[];
    targetCount: number;
  };
}
