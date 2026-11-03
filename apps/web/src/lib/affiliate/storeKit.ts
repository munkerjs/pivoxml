// Affiliate mağaza kurucu — SAF (istemci de import eder: tipler + sabitler + şablonlar; db/ağ yok).
// Pivomart sihirbazından AYRI ve sade: satış/kargo/havale/mesafeli satış yok. Site WooCommerce + PivoAffiliate (≥1.0.0,
// KENDİ BAŞINA çalışan affiliate inceleme/blog teması; Pivomart KURULMAZ) ile kurulur, ürünler harici ürün olarak yayınlanır,
// içerik seçilen dilde AI ile üretilir. Tasarım/menü/ana sayfa = temanın kendi paketi (affiliateThemePackage →
// eklenti `POST /pivoaffiliate/apply` → temanın pa_apply_package; biçim wordpress/pivoaffiliate/inc/core/package.php).
import type { CategoryTree } from "../storefront/types";

export type AfPhase = "provision" | "store" | "texts" | "terms" | "content" | "products" | "pages" | "apply";
export const AF_PHASES: { id: AfPhase; label: string }[] = [
  { id: "provision", label: "WooCommerce + PivoAffiliate teması kurulumu (bakım modu açık)" },
  { id: "store", label: "Dil, affiliate ayarları, Merchant beslemesi kapalı" },
  { id: "texts", label: "Tema metinleri çevirisi (Türkçe/İngilizce dışındaki dillerde, AI)" },
  { id: "terms", label: "Kategori ağacı" },
  { id: "content", label: "Eksik ürün içerikleri (AI, seçilen dilde)" },
  { id: "products", label: "Ürünlerin yayını (harici ürün, ortaklık kimlikli link)" },
  { id: "pages", label: "Hakkımızda, iletişim, gizlilik, çerez, ortaklık bildirimi" },
  { id: "apply", label: "Tema tasarımı (ana sayfa düzeni, menüler, renkler, blog sayfası)" },
];

export interface AfSelection { categoryIds: string[]; brandIds: string[]; productIds: string[]; all: boolean; limit: number }
export interface AfBuildState {
  done: Partial<Record<AfPhase, { ok: boolean; at: string; detail?: string }>>;
  catSlug: Record<string, string>; catId: Record<string, number>;
  pages: { slug: string; title: string; id: number; legal?: boolean }[];
  contentOffset?: number; productOffset?: number; published?: number; failed?: number; textChunk?: number;
}
export interface AfBlueprint {
  version: 1; mode: "affiliate";
  lang: string; storeName: string; tagline: string; preset: string;
  colors?: { primary?: string; secondary?: string };
  operator: { name: string; email: string; country?: string };
  selection: AfSelection;
  /** Kurulumda içeriği olmayan ürünler için AI içerik üretilsin mi. */
  genContent: boolean;
  productIds?: string[];
  build?: AfBuildState;
}

export const emptyAfBuild = (): AfBuildState => ({ done: {}, catSlug: {}, catId: {}, pages: [] });

/** İçerik dili → WordPress yerel ayarı (store-setup "language"). */
export function wpLocale(lang: string): string {
  const m: Record<string, string> = { tr: "tr_TR", en: "en_US", de: "de_DE", fr: "fr_FR", es: "es_ES", it: "it_IT", nl: "nl_NL", pl: "pl_PL", sv: "sv_SE", pt: "pt_BR", ja: "ja", ar: "ar" };
  return m[lang] ?? "en_US";
}

/** Tema metin paketi: tr ve en hazır; diğer dillerde tema İngilizce paketi kullanır (tema ayarı lang = en; "texts" fazı çevirir). */
export const themeLang = (lang: string) => (lang === "tr" ? "tr" : "en");

// ── Ana sayfa düzenleri (temanın home.layout seçenekleri; wordpress/pivoaffiliate/inc/core/settings.php) ──────

export const AF_PRESETS: { id: "editorial" | "grid" | "compact"; title: string; text: string }[] = [
  { id: "editorial", title: "Dergi", text: "Büyük öne çıkan inceleme + yanında iki inceleme; altında kategoriler, son incelemeler ve blog yazıları." },
  { id: "grid", title: "Izgara", text: "Öne çıkan incelemeler eşit kartlarla; görsel ağırlıklı, çok ürünlü siteler için." },
  { id: "compact", title: "Sade liste", text: "Görsel + başlık satırları; az görselli ya da metin ağırlıklı siteler için." },
];
export const afPresetId = (id: string | undefined) => (AF_PRESETS.some((p) => p.id === id) ? id! : "editorial");

// ── Kategori özeti ─────────────────────────────────────────────────────────

export interface AfCat { id: string; parentId: string | null; name: string; count: number }
export interface AfDigestCat { ref: string; key: string; name: string; path: string; parentRef: string | null; count: number }

/** Seçili ürünlerin kategorileri + ataları → CategoryTree (key = kategori id) ve C# başvurulu özet. */
export function affiliateDigest(cats: AfCat[], usedIds: Set<string>): { tree: CategoryTree; digest: { categories: AfDigestCat[] } } {
  const byId = new Map(cats.map((c) => [c.id, c]));
  const keep = new Set<string>();
  for (const id of usedIds) {
    let cur = byId.get(id);
    for (let i = 0; cur && i < 10 && !keep.has(cur.id); i++) { keep.add(cur.id); cur = cur.parentId ? byId.get(cur.parentId) : undefined; }
  }
  const nodes = cats.filter((c) => keep.has(c.id));
  const ref = new Map(nodes.map((c, i) => [c.id, `C${i + 1}`]));
  const pathOf = (c: AfCat): string => {
    const parts: string[] = [];
    let cur: AfCat | undefined = c;
    for (let i = 0; cur && i < 10; i++) { parts.unshift(cur.name); cur = cur.parentId ? byId.get(cur.parentId) : undefined; }
    return parts.join(" > ");
  };
  return {
    tree: { nodes: nodes.map((c) => ({ key: c.id, name: c.name, ...(c.parentId && keep.has(c.parentId) ? { parentKey: c.parentId } : {}) })), assign: {} },
    digest: {
      categories: nodes.map((c) => ({
        ref: ref.get(c.id)!, key: c.id, name: c.name, path: pathOf(c), parentRef: c.parentId ? ref.get(c.parentId) ?? null : null, count: c.count,
      })),
    },
  };
}

// ── Yasal / kurumsal sayfalar ───────────────────────────────────────────────

export interface AfPageCtx { siteName: string; siteUrl: string; operatorName: string; email: string; country?: string; date: string }
export interface AfPage { slug: string; title: string; content: string; legal: boolean }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Affiliate sitesinin sayfaları (tr / en şablonu; diğer dillerde en — kurulum AI ile çevirmeyi dener).
 * İçerik ayarlardan gelen gerçek bilgiyle (işleten, e-posta); sahte iddia, garanti, satış koşulu YOK (satış Amazon'da).
 */
export function affiliatePages(lang: string, c: AfPageCtx): AfPage[] {
  const n = esc(c.siteName), op = esc(c.operatorName), em = esc(c.email), url = esc(c.siteUrl);
  if (lang === "tr") {
    return [
      { slug: "hakkimizda", title: "Hakkımızda", legal: false, content: `<p>${n}, ürünleri araştırıp karşılaştırmanıza yardımcı olan bağımsız bir inceleme sitesidir. İncelemelerimiz üretici bilgileri, teknik özellikler ve müşterilerin genel geri bildirimlerinin derlenmesiyle hazırlanır.</p><p>Sitemizde ürün satışı yapılmaz. “Amazon'dan satın al” bağlantıları sizi ürünün Amazon sayfasına yönlendirir; satın alma, ödeme, teslimat ve iade işlemleri tamamen Amazon tarafından yürütülür.</p><p>Bu site ${op} tarafından işletilmektedir. Bize <a href="mailto:${em}">${em}</a> adresinden ulaşabilirsiniz.</p>` },
      { slug: "iletisim", title: "İletişim", legal: false, content: `<p>Soru, öneri ve düzeltme talepleriniz için <a href="mailto:${em}">${em}</a> adresine yazabilirsiniz.</p><p>Sipariş, ödeme, kargo ve iade konularında ürünü satın aldığınız Amazon ile iletişime geçmeniz gerekir; bu işlemler sitemiz üzerinden yapılmaz.</p>` },
      { slug: "ortaklik-bildirimi", title: "Ortaklık Bildirimi", legal: true, content: `<p>${n}, Amazon Ortaklık Programı'na (Amazon Associates) katılımcıdır. Bu program, sitelerin Amazon'a bağlantı vererek reklam ücreti kazanmasını sağlamak için tasarlanmış bir ortaklık reklam programıdır.</p><p><strong>Bir Amazon ortağı olarak uygun alışverişlerden kazanç sağlıyoruz.</strong> Sitemizdeki bağlantılardan Amazon'a gidip alışveriş yaptığınızda, sizin ödediğiniz tutar değişmeden Amazon'dan küçük bir komisyon alabiliriz.</p><p>Bu kazanç incelemelerimizin içeriğini etkilemez; ürünlerin olumlu ve olumsuz yönlerini birlikte paylaşırız. Fiyat ve stok bilgisi Amazon'da gösterilir ve değişebilir.</p>` },
      { slug: "gizlilik-politikasi", title: "Gizlilik Politikası", legal: true, content: `<p>Son güncelleme: ${esc(c.date)}</p><h2>Veri sorumlusu</h2><p>${url} adresindeki site ${op} tarafından işletilir. İletişim: <a href="mailto:${em}">${em}</a>.</p><h2>Topladığımız bilgiler</h2><p>Sitemizde üyelik ya da satış yoktur. Bize e-posta ile yazarsanız ad ve e-posta adresiniz yalnız yanıt vermek için kullanılır. Bülten kaydında e-posta adresiniz yalnız onayınızla ve bülten gönderimi için saklanır; dilediğiniz an ayrılabilirsiniz.</p><h2>Çerezler ve ölçüm</h2><p>Sitenin çalışması için gerekli çerezler kullanılır. Analiz ve reklam çerezleri yalnız çerez bildiriminde izin verirseniz çalışır. Ayrıntılar için Çerez Politikası sayfasına bakın.</p><h2>Amazon bağlantıları</h2><p>“Amazon'dan satın al” bağlantılarına tıkladığınızda Amazon sitesine geçersiniz; orada Amazon'un kendi gizlilik ve çerez politikaları geçerlidir. Hangi ürünün kaç kez tıklandığını kişisel veri olmadan, toplu olarak sayarız.</p><h2>Haklarınız</h2><p>Kişisel verilerinize erişme, düzeltme ve silinmesini isteme haklarınız vardır. Talepleriniz için <a href="mailto:${em}">${em}</a> adresine yazın.</p>` },
      { slug: "cerez-politikasi", title: "Çerez Politikası", legal: true, content: `<p>Son güncelleme: ${esc(c.date)}</p><p>Çerezler, siteyi ziyaret ettiğinizde tarayıcınıza kaydedilen küçük dosyalardır.</p><h2>Zorunlu çerezler</h2><p>Sitenin güvenli ve doğru çalışması, tercihlerinizin hatırlanması için kullanılır; kapatılamaz.</p><h2>Analiz ve reklam çerezleri</h2><p>Ziyaretçi istatistiklerini ölçmek ve ilgili reklamlar göstermek içindir. Yalnız izin verirseniz çalışır; izninizi sayfanın altındaki “Gizlilik tercihleri” bağlantısından istediğiniz an değiştirebilirsiniz.</p><h2>Üçüncü taraflar</h2><p>Amazon'a geçtiğinizde Amazon'un çerezleri kendi politikalarına tabidir.</p>` },
    ];
  }
  return [
    { slug: "about", title: "About Us", legal: false, content: `<p>${n} is an independent review site that helps you research and compare products. Our reviews are based on manufacturer information, specifications and aggregated customer feedback.</p><p>We do not sell products. “Buy on Amazon” links take you to the product page on Amazon; ordering, payment, delivery and returns are handled entirely by Amazon.</p><p>This site is operated by ${op}. You can reach us at <a href="mailto:${em}">${em}</a>.</p>` },
    { slug: "contact", title: "Contact", legal: false, content: `<p>For questions, suggestions or corrections, email <a href="mailto:${em}">${em}</a>.</p><p>For orders, payment, shipping and returns, please contact Amazon, where the purchase was made; these are not handled on this site.</p>` },
    { slug: "affiliate-disclosure", title: "Affiliate Disclosure", legal: true, content: `<p>${n} is a participant in the Amazon Services LLC Associates Program, an affiliate advertising program designed to provide a means for sites to earn advertising fees by advertising and linking to Amazon.</p><p><strong>As an Amazon Associate we earn from qualifying purchases.</strong> If you buy through our links, we may receive a small commission at no extra cost to you.</p><p>This never changes what we write: we share both the strengths and the drawbacks of every product. Prices and availability are shown on Amazon and may change.</p>` },
    { slug: "privacy-policy", title: "Privacy Policy", legal: true, content: `<p>Last updated: ${esc(c.date)}</p><h2>Who we are</h2><p>The site at ${url} is operated by ${op}. Contact: <a href="mailto:${em}">${em}</a>.</p><h2>Information we collect</h2><p>There are no accounts or sales on this site. If you email us, your name and email address are used only to reply. If you subscribe to our newsletter, your email is stored only with your consent and only to send the newsletter; you can unsubscribe at any time.</p><h2>Cookies and analytics</h2><p>We use cookies that are necessary for the site to work. Analytics and advertising cookies run only if you allow them in the cookie notice. See our Cookie Policy for details.</p><h2>Amazon links</h2><p>When you click a “Buy on Amazon” link you leave our site and Amazon's own privacy and cookie policies apply. We count clicks per product in aggregate, without personal data.</p><h2>Your rights</h2><p>You may request access to, correction of, or deletion of your personal data by emailing <a href="mailto:${em}">${em}</a>.</p>` },
    { slug: "cookie-policy", title: "Cookie Policy", legal: true, content: `<p>Last updated: ${esc(c.date)}</p><p>Cookies are small files stored in your browser when you visit a site.</p><h2>Necessary cookies</h2><p>Used to keep the site secure and working and to remember your choices; they cannot be turned off.</p><h2>Analytics and advertising cookies</h2><p>Used to measure visits and show relevant ads. They run only with your consent, which you can change at any time via the “Privacy settings” link at the bottom of the page.</p><h2>Third parties</h2><p>Once you move to Amazon, Amazon's cookies are subject to its own policies.</p>` },
  ];
}

// ── Tema paketi (POST /pivoaffiliate/apply) ─────────────────────────────────

export interface AfThemePackage {
  settings: Record<string, string | number | boolean>;
  menus: { primary: AfMenuItem[]; footer: AfMenuItem[] };
  front: { home: { slug: string; title: string }; blog: { slug: string; title: string } };
}
export type AfMenuItem = { type: "cat" | "page"; slug: string; title?: string } | { type: "blog" | "home" | "shop"; title?: string };

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Kurulumun "apply" fazı: ayarlar (dil, düzen, renkler, başlık/slogan, ürün sayfası bölümleri) + menüler (ana: ürün sayısı en
 * çok üst kategoriler + Blog; alt: kurumsal/yasal sayfalar) + statik ana sayfa ve blog sayfası. Tema her şeyi önce doğrular.
 * Blog menü öğesi yalnız sitede yayında yazı varsa eklenir (tema karar verir).
 */
export function affiliateThemePackage(
  bp: Pick<AfBlueprint, "lang" | "storeName" | "tagline" | "preset" | "colors">,
  ctx: { categories: { slug: string; count: number; top: boolean }[]; pages: { slug: string; title: string; legal?: boolean }[] },
): AfThemePackage {
  const tr = bp.lang === "tr";
  const settings: AfThemePackage["settings"] = {
    lang: themeLang(bp.lang),
    "home.layout": afPresetId(bp.preset),
    "home.hero_title": bp.storeName.trim().slice(0, 300),
    "home.hero_text": bp.tagline.trim().slice(0, 2000),
    "footer.about": bp.tagline.trim().slice(0, 2000),
    "disclosure.amazon": true,
    "product.compare": true,
    "product.videos": true,
    "product.updated": true,
    "product.sticky": true,
  };
  if (bp.colors?.primary && HEX.test(bp.colors.primary)) settings["tokens.primary"] = bp.colors.primary;
  if (bp.colors?.secondary && HEX.test(bp.colors.secondary)) settings["tokens.accent"] = bp.colors.secondary;
  const top = ctx.categories.filter((c) => c.top && c.slug).sort((a, b) => b.count - a.count).slice(0, 6);
  return {
    settings,
    menus: {
      primary: [...top.map((c) => ({ type: "cat" as const, slug: c.slug })), { type: "blog" as const, title: "Blog" }],
      footer: ctx.pages.filter((p) => p.slug).slice(0, 12).map((p) => ({ type: "page" as const, slug: p.slug, title: p.title })),
    },
    front: {
      home: tr ? { slug: "ana-sayfa", title: "Ana sayfa" } : { slug: "home", title: "Home" },
      blog: { slug: "blog", title: "Blog" },
    },
  };
}
