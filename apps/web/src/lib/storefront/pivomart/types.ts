// AI Mağaza Kurucu (Pivomart) — sihirbazın sakladığı yapılandırma (channels.settings.pmStoreBlueprint). İstemci de import
// eder: yalnız tipler + saf sabitler (DB değeri yok).
import type { ClaimWarning } from "../merchantFacts";
import type { CategoryTree, StoreCompany, StoreSmtp } from "../types";
import type { TermContent, PageMeta } from "./content";
import type { CatalogDigest } from "./digest";
import type { PmPlan } from "./plan";

export interface PmSelection {
  brands: string[]; categories: string[]; ids: string[];
  priceMin?: number | null; priceMax?: number | null; inStock?: boolean;
  /** Mağazada yayınlanacak en çok ürün. */
  targetCount: number;
}

export interface PmStoreRules {
  currency: string; taxIncluded: boolean;
  flatShipping: string; freeShippingMin: string;
  handlingDays: number; transitDays?: string; returnDays: number; returnShippingPayer: "seller" | "buyer";
  cutoff?: string; productsPerPage?: number; language?: string;
}

export type PmPhase = "provision" | "store" | "terms" | "products" | "brands" | "compat" | "pages" | "apply" | "seo" | "check";
export const PM_PHASES: { id: PmPhase; label: string }[] = [
  { id: "provision", label: "WooCommerce + Pivomart kurulumu (bakım modu açık)" },
  { id: "store", label: "Mağaza ayarları (para birimi, vergi, kargo, satıcı)" },
  { id: "terms", label: "Kategoriler + açıklamalar + SEO" },
  { id: "products", label: "Ürünlerin yayını" },
  { id: "brands", label: "Marka açıklamaları + SEO" },
  { id: "compat", label: "Uyumlu ürünler (PivoXML'de onaylı gruplar)" },
  { id: "pages", label: "Kurumsal + yasal sayfalar" },
  { id: "apply", label: "Pivomart tasarımı (ayarlar, ana sayfa, menüler)" },
  { id: "seo", label: "Sayfa meta bilgileri" },
  { id: "check", label: "Kontrol" },
];

export interface PmBuildState {
  done: Partial<Record<PmPhase, { ok: boolean; at: string; detail?: string }>>;
  /** Katalog ref → site slug / kimlik (terms + brands fazları doldurur). */
  catSlug: Record<string, string>; catId: Record<string, number>;
  brandSlug: Record<string, string>; brandId: Record<string, number>;
  pages: { slug: string; title: string; id: number; legal?: boolean }[];
  /** products fazı parça parça ilerler. */
  productOffset?: number; published?: number; failed?: number;
  report?: { warnings: string[]; missing: string[] };
}

export interface PmBlueprint {
  version: 1;
  niche: string; storeName?: string; language?: string;
  selection: PmSelection;
  company: StoreCompany;
  rules: PmStoreRules;
  extra: { whatsapp?: string; hours?: string; returnCarriers?: string };
  social: { icon: string; url: string }[];
  /** Havale/EFT hesapları (WooCommerce BACS; "Banka hesap bilgileri" sayfası yalnız hesap varsa açılır). */
  bank?: { account_name: string; bank_name: string; iban: string }[];
  smtp?: StoreSmtp;
  tree?: CategoryTree;
  /** Seçime uyan kartlar (kurulumda yayınlanacaklar; targetCount ile sınırlı). */
  cardIds?: string[];
  digest?: CatalogDigest;
  plan?: PmPlan;
  warnings?: ClaimWarning[];
  content?: { categories: TermContent[]; brands: TermContent[]; pages: PageMeta[] };
  /** Görsel anahtarı ("<bölüm>/<öğe>[/<satır>]", "logo", "icon") → adres ya da sitedeki medya kimliği. */
  images: Record<string, string | number>;
  /** Medya kimliğiyle saklanan görsellerin önizleme adresleri (logo, mobil logo, simge, AI görselleri). */
  imageUrls?: Record<string, string>;
  build?: PmBuildState;
}

export const emptyBuildState = (): PmBuildState => ({ done: {}, catSlug: {}, catId: {}, brandSlug: {}, brandId: {}, pages: [] });
