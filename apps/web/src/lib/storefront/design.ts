// Sihirbaz tasarım sabitleri: font çiftleri, palet presetleri + blueprint varsayılan doldurucular.
import type { StoreBlueprint, StoreFooter, StoreHeader, StoreWcSettings, MenuItem, HomeBlockKey, HomeBlockRow } from "./types";
import { uiStrings, TR_LEGAL_LABELS } from "./i18n";

/** Küratörlü Google Fonts çiftleri (başlık + gövde). Wizard'da tek tıkla seçilir. */
export const FONT_PAIRS: { id: string; label: string; heading: string; body: string }[] = [
  { id: "poppins-inter", label: "Modern & Net", heading: "Poppins", body: "Inter" },
  { id: "montserrat-open", label: "Güçlü & Ferah", heading: "Montserrat", body: "Open Sans" },
  { id: "playfair-lato", label: "Zarif & Klasik", heading: "Playfair Display", body: "Lato" },
  { id: "manrope-manrope", label: "Minimal Tekli", heading: "Manrope", body: "Manrope" },
  { id: "nunito-nunito", label: "Yumuşak & Sıcak", heading: "Nunito", body: "Nunito Sans" },
  { id: "sora-inter", label: "Teknolojik", heading: "Sora", body: "Inter" },
  { id: "dmserif-dmsans", label: "Editöryel", heading: "DM Serif Display", body: "DM Sans" },
  { id: "outfit-inter", label: "Çağdaş", heading: "Outfit", body: "Inter" },
];

/** Hazır renk paletleri (accent/primary/bg/text). brandKits.ts ile uyumlu, genişletilmiş. */
export const WIZARD_PALETTES: { id: string; name: string; accent: string; primary: string; bg: string; text: string }[] = [
  { id: "rose", name: "Gül Kurusu", accent: "#e11d48", primary: "#1f2937", bg: "#fff1f2", text: "#111827" },
  { id: "amber", name: "Sıcak Kum", accent: "#f59e0b", primary: "#292524", bg: "#fffbeb", text: "#1c1917" },
  { id: "emerald", name: "Zümrüt", accent: "#059669", primary: "#064e3b", bg: "#ecfdf5", text: "#022c22" },
  { id: "ocean", name: "Okyanus", accent: "#0ea5e9", primary: "#0c4a6e", bg: "#f0f9ff", text: "#0f172a" },
  { id: "violet", name: "Menekşe", accent: "#7c3aed", primary: "#2e1065", bg: "#f5f3ff", text: "#1e1b4b" },
  { id: "noir", name: "Siyah-Beyaz", accent: "#111827", primary: "#000000", bg: "#ffffff", text: "#111827" },
  { id: "coral", name: "Mercan", accent: "#fb7185", primary: "#881337", bg: "#fff1f2", text: "#4c0519" },
  { id: "forest", name: "Orman", accent: "#65a30d", primary: "#1a2e05", bg: "#f7fee7", text: "#1a2e05" },
];

export function fontPairId(heading: string, body: string): string {
  return FONT_PAIRS.find((f) => f.heading === heading && f.body === body)?.id ?? "custom";
}

/** Ana sayfa blok kataloğu — etiket + kısa açıklama (store-builder Ana Sayfa Düzeni listesi). */
export const HOME_BLOCKS: { key: HomeBlockKey; label: string; desc: string }[] = [
  { key: "hero", label: "Hero (Vitrin)", desc: "En üst — başlık + görsel + buton" },
  { key: "usp", label: "Avantajlar / Rozetler", desc: "İkon + kısa metin şeridi" },
  { key: "promo", label: "Promo Bannerlar", desc: "3'lü görsel + kategori linki" },
  { key: "category", label: "Kategori Şeridi", desc: "Kategorilere yönlendiren tanıtım bandı" },
  { key: "products", label: "Ürün Blokları", desc: "Çok satan/yeni/fırsat vitrinleri" },
  { key: "about", label: "Hakkımızda (özet)", desc: "Kısa tanıtım metni" },
  { key: "faq", label: "Sık Sorulanlar", desc: "Soru-cevap akordeon" },
  { key: "cta", label: "Çağrı Bandı (CTA)", desc: "Alt eylem çağrısı bandı" },
];

/** Varsayılan ana sayfa düzeni: kanonik sıra, hepsi açık. */
export function defaultHomeLayout(): HomeBlockRow[] {
  return HOME_BLOCKS.map((b) => ({ key: b.key, enabled: true }));
}

/** Kaydedilmiş düzeni normalize et: eksik blokları sona ekle, geçersizleri at (ileri/geri uyum). */
export function normalizeHomeLayout(layout?: HomeBlockRow[]): HomeBlockRow[] {
  const valid = new Set(HOME_BLOCKS.map((b) => b.key));
  const seen = new Set<HomeBlockKey>();
  const out: HomeBlockRow[] = [];
  for (const row of layout ?? []) {
    if (valid.has(row.key) && !seen.has(row.key)) { out.push({ key: row.key, enabled: row.enabled !== false }); seen.add(row.key); }
  }
  for (const b of HOME_BLOCKS) if (!seen.has(b.key)) out.push({ key: b.key, enabled: true });
  return out;
}

/** Hazır promo banner kalıbı. promptHint = AI görsel üretiminde ön-doldurulacak arka plan tarifi (overlay için metinsiz). */
export interface PromoPreset {
  id: string;
  name: string;
  banners: { heading: string; sub: string; ctaText: string; textMode: "overlay" | "embed"; promptHint: string }[];
}

/**
 * "Kalıp Uygula" ile 3 bannerı tek tıkla dolduran hazır kalıplar. Görselleri kullanıcı AI/Pexels/yükle ile
 * ekler (promptHint ImagePicker'a ön-doldurulur); kategori linkleri mağazanın kategorilerinden atanır.
 */
export const PROMO_PRESETS: PromoPreset[] = [
  {
    id: "value-props",
    name: "Değer Önerileri (güvenli ödeme • toplu alım • kargo)",
    // Merchant "yanlış beyan": kalıplar doğrulanamayan vaat içermez ("orijinal", "aynı gün", "garanti" YOK).
    banners: [
      { heading: "GÜVENLİ ALIŞVERİŞ", sub: "SSL korumalı ödeme • Sipariş takibi", ctaText: "Ürünleri İncele", textMode: "overlay", promptHint: "modern minimalist e-ticaret banner arka planı, premium ürün kalitesi teması, koyu profesyonel ton, sol tarafta metin için boşluk, fotogerçekçi, yüksek çözünürlük" },
      { heading: "TOPLU ALIMDA AVANTAJ", sub: "Adet arttıkça birim fiyat düşer", ctaText: "Ürünleri İncele", textMode: "overlay", promptHint: "depo / toptan satış temalı banner arka planı, istiflenmiş kutular ve raflar, koyu profesyonel ton, sol tarafta metin boşluğu, fotogerçekçi" },
      { heading: "HIZLI HAZIRLIK", sub: "Kargo süresi ürün sayfasında yazar", ctaText: "Ürünleri İncele", textMode: "overlay", promptHint: "kargo / lojistik temalı banner arka planı, konveyör bant üzerinde koliler, hız ve hareket hissi, koyu ton, fotogerçekçi" },
    ],
  },
  {
    id: "campaign",
    name: "Vitrin (indirimli • yeni • çok satan)",
    banners: [
      { heading: "İNDİRİMLİ ÜRÜNLER", sub: "İndirimdeki ürünleri gör", ctaText: "İndirimleri Gör", textMode: "overlay", promptHint: "canlı renkli kampanya/indirim banner arka planı, enerjik atmosfer, sol tarafta metin boşluğu, fotogerçekçi" },
      { heading: "YENİ SEZON", sub: "Taze koleksiyon", ctaText: "Yenileri Keşfet", textMode: "overlay", promptHint: "modern yeni sezon vitrin banner arka planı, ferah aydınlık kompozisyon, sol tarafta metin boşluğu, fotogerçekçi" },
      { heading: "ÇOK SATANLAR", sub: "En çok tercih edilenler", ctaText: "İncele", textMode: "overlay", promptHint: "popüler ürünler / trend temalı banner arka planı, dikkat çekici, sol tarafta metin boşluğu, fotogerçekçi" },
    ],
  },
];

/** Standart mağaza menüsü — katalog sayfalarına dinamik bağlanır (Çok Satanlar/Yeni/Fırsat). */
export function defaultMenu(language?: string): MenuItem[] {
  const t = uiStrings(language);
  return [
    { title: t.menuHome, url: "/" },
    { title: t.menuBest, slug: "cok-satanlar" },
    { title: t.menuNew, slug: "yeni-urunler" },
    { title: t.menuDeals, slug: "firsat-urunleri" },
    { title: t.menuShop, slug: "magaza" },
  ];
}

export function defaultHeader(language?: string): StoreHeader {
  return { sticky: true, showSearch: true, menu: defaultMenu(language) };
}

export function defaultFooter(bp: StoreBlueprint): StoreFooter {
  const t = uiStrings(bp.language);
  const rights = uiStrings(bp.language).pageShop === "Shop" ? "All rights reserved." : "Tüm hakları saklıdır.";
  return {
    about: bp.plan.tagline || bp.plan.about?.body?.slice(0, 160) || "",
    links: [
      // Hakkımızda/İletişim dile duyarlı; TR-mevzuat linkleri Türkçe (içerik Türk hukuku).
      { title: t.topAbout, slug: "hakkimizda" },
      { title: t.topContact, slug: "iletisim" },
      { title: TR_LEGAL_LABELS.distanceSales, slug: "mesafeli-satis-sozlesmesi" },
      { title: TR_LEGAL_LABELS.privacy, slug: "gizlilik-politikasi" },
      { title: TR_LEGAL_LABELS.cancelRefund, slug: "iade-ve-iptal-kosullari" },
    ],
    social: [],
    copyright: `© ${bp.plan.storeName} — ${rights}`,
  };
}

export function defaultWc(): StoreWcSettings {
  return { currency: "TRY", taxIncluded: true, flatShipping: "49.90", freeShippingMin: "750", comingSoon: false, language: "tr_TR", productsPerPage: 12 };
}

/** Blueprint'e header/footer/wc yoksa doldur — wizard tüm adımlarda dolu state bekler. */
export function withStoreDefaults(bp: StoreBlueprint): StoreBlueprint {
  return {
    ...bp,
    header: bp.header ?? defaultHeader(bp.language),
    footer: bp.footer ?? defaultFooter(bp),
    wc: bp.wc ?? defaultWc(),
  };
}
