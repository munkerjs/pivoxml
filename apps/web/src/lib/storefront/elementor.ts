// Elementor _elementor_data üreteci — saf-REST ile satışa hazır ana sayfa/landing üretir.
// Yalnız ÜCRETSİZ core Elementor widget'ları + ürün ızgarası için WooCommerce shortcode kullanır
// (Elementor Pro/ProElements Woo widget'larına bağımlı DEĞİL → her kurulumda render eder).
//
// Çıktı: plugin'in POST /velocity/v1/page ucuna `elementor_data` olarak geçilecek section dizisi.
import type { StoreDesign, StorePlan, StoreUsp } from "./types";

/* ------------------------------------------------------------------ primitives */

type ElNode = {
  id: string;
  elType: "section" | "column" | "widget";
  settings: Record<string, unknown>;
  elements: ElNode[];
  widgetType?: string;
  isInner?: boolean;
};

let _seq = 0;
/** Elementor öğe id'si: doküman içinde benzersiz 7 karakter (a-z0-9). */
function eid(): string {
  _seq = (_seq + 1) % 0xffff;
  const rnd = Math.floor(Math.random() * 0xfffff).toString(36);
  return (rnd + _seq.toString(36) + "0000000").slice(0, 7);
}

function section(children: ElNode[], settings: Record<string, unknown> = {}, isInner = false): ElNode {
  return { id: eid(), elType: "section", settings, elements: children, isInner };
}
function column(children: ElNode[], settings: Record<string, unknown> = {}): ElNode {
  return { id: eid(), elType: "column", settings: { _column_size: 100, _inline_size: null, ...settings }, elements: children };
}
function widget(widgetType: string, settings: Record<string, unknown>): ElNode {
  return { id: eid(), elType: "widget", widgetType, settings, elements: [] };
}

const px = (n: number) => ({ unit: "px", size: n, sizes: [] });
const gap = (top: number, bottom: number, left = 0, right = 0) => ({ unit: "px", top: String(top), bottom: String(bottom), left: String(left), right: String(right), isLinked: false });
const radius = (n: number) => ({ unit: "px", top: String(n), right: String(n), bottom: String(n), left: String(n), isLinked: true });

/* ---- kontrast: buton/başlık metni arka plana göre otomatik okunur renk (WCAG relative luminance) ---- */
function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const ch = (i: number) => parseInt(n.slice(i, i + 2), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const r = ch(0), g = ch(2), b = ch(4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
/** Verilen arka plan üzerinde okunur metin rengi (açık zeminde koyu, koyu zeminde beyaz). */
function contrastText(bg: string): string {
  return /^#[0-9a-fA-F]{3,8}$/.test(bg) && luminance(bg) > 0.42 ? "#111827" : "#ffffff";
}
/** Yumuşak/şeffaf alt-metin: okunur metnin %80'i. */
function softText(bg: string): string {
  return contrastText(bg) === "#111827" ? "#374151" : "#ffffffcc";
}

/* ------------------------------------------------------------------ widgets */

function heading(title: string, opts: { size?: string; color?: string; align?: string; fontSize?: number; weight?: string; font?: string } = {}): ElNode {
  const s: Record<string, unknown> = {
    title,
    header_size: opts.size ?? "h2",
    align: opts.align ?? "center",
  };
  if (opts.color) s.title_color = opts.color;
  if (opts.fontSize || opts.weight || opts.font) {
    s.typography_typography = "custom";
    if (opts.font) s.typography_font_family = opts.font;
    if (opts.fontSize) s.typography_font_size = px(opts.fontSize);
    if (opts.weight) s.typography_font_weight = opts.weight;
  }
  return widget("heading", s);
}

/** text-editor widget'ı editor HTML'ini HAM render eder; AI/serbest metni her zaman kaçışla (stored-XSS savunması). */
function escHtml(v: string): string {
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function text(content: string, opts: { color?: string; align?: string; font?: string; fontSize?: number } = {}): ElNode {
  const s: Record<string, unknown> = { editor: `<p>${escHtml(content)}</p>`, align: opts.align ?? "center" };
  if (opts.color) s.text_color = opts.color;
  if (opts.font || opts.fontSize) {
    s.typography_typography = "custom";
    if (opts.font) s.typography_font_family = opts.font;
    if (opts.fontSize) s.typography_font_size = px(opts.fontSize);
  }
  return widget("text-editor", s);
}

function button(t: string, url: string, opts: { bg?: string; color?: string; align?: string; size?: string } = {}): ElNode {
  const s: Record<string, unknown> = {
    text: t,
    link: { url, is_external: "", nofollow: "" },
    align: opts.align ?? "center",
    size: opts.size ?? "lg",
    border_radius: radius(8),
  };
  if (opts.bg) {
    // Buton metni HER ZAMAN arka planına göre kontrastlı (beyaz-üstüne-beyaz "görünmez buton" bug'ı çözülür).
    const txt = opts.color ?? contrastText(opts.bg);
    s.background_color = opts.bg;
    s.button_text_color = txt;
    s.hover_color = txt;
    s.background_hover_color = opts.bg;
  } else if (opts.color) {
    s.button_text_color = opts.color;
  }
  return widget("button", s);
}

function icon(faClass: string, color: string, size = 44): ElNode {
  return widget("icon", {
    selected_icon: { value: faClass, library: faClass.startsWith("far") ? "fa-regular" : "fa-solid" },
    view: "default",
    primary_color: color,
    size: px(size),
    align: "center",
  });
}

/** Ürün ızgarası: WooCommerce shortcode widget'ı (ücretsiz, her kurulumda çalışır). */
function shortcode(sc: string): ElNode {
  return widget("shortcode", { shortcode: sc });
}

function spacer(h: number): ElNode {
  return widget("spacer", { space: px(h) });
}

/* ------------------------------------------------------------------ sections */

function heroSection(plan: StorePlan, d: StoreDesign): ElNode {
  const img = plan.hero.image;
  // Görsel varsa metin beyaz (koyu perde üstünde); yoksa primary zemine göre kontrast.
  const headColor = img ? "#ffffff" : contrastText(d.primary);
  const subColor = img ? "#ffffffcc" : softText(d.primary);
  const settings: Record<string, unknown> = { padding: gap(img ? 120 : 96, img ? 120 : 96), content_width: "boxed" };
  if (img) {
    settings.background_background = "classic";
    settings.background_image = { url: img, id: plan.hero.imageMediaId ?? "" };
    settings.background_position = "center center";
    settings.background_size = "cover";
    // Koyu perde (metin okunurluğu) — kullanıcı sihirbazda 0-80 ayarlar.
    settings.background_overlay_background = "classic";
    settings.background_overlay_color = "#000000";
    settings.background_overlay_opacity = { unit: "px", size: Math.min(80, Math.max(0, plan.hero.overlay ?? 45)) / 100, sizes: [] };
  } else {
    settings.background_background = "classic";
    settings.background_color = d.primary;
  }
  return section(
    [
      column([
        heading(plan.hero.heading, { size: "h1", color: headColor, fontSize: d.template === "bold" ? 52 : 42, weight: "700", font: d.headingFont }),
        text(plan.hero.sub, { color: subColor, fontSize: 18, font: d.bodyFont }),
        spacer(12),
        button(plan.hero.ctaText, plan.hero.ctaUrl, { bg: d.accent, size: "xl" }),
      ]),
    ],
    settings,
  );
}

function uspSection(usps: StoreUsp[], d: StoreDesign): ElNode {
  const cols = usps.slice(0, 4).map((u) =>
    column(
      [icon(u.icon || "fas fa-check", d.accent), heading(u.title, { size: "h4", color: d.text, fontSize: 18, weight: "600", font: d.headingFont }), text(u.text, { color: d.text, fontSize: 14, font: d.bodyFont })],
      { _column_size: Math.floor(100 / Math.max(1, Math.min(4, usps.length))) },
    ),
  );
  return section(cols, { background_background: "classic", background_color: d.bg, padding: gap(56, 56), gap: "extended" });
}

function productBlockSection(headingText: string, sc: string, d: StoreDesign, bg: string): ElNode {
  return section(
    [column([heading(headingText, { size: "h2", color: d.text, fontSize: 30, weight: "700", font: d.headingFont }), spacer(8), shortcode(sc)])],
    { background_background: "classic", background_color: bg, padding: gap(64, 64), content_width: "boxed" },
  );
}

function ctaBandSection(plan: StorePlan, d: StoreDesign): ElNode {
  const onAccent = contrastText(d.accent);
  // Buton, accent bant üzerinde kontrast oluştursun: accent koyuysa beyaz buton, açıksa koyu buton.
  const btnBg = onAccent === "#ffffff" ? "#ffffff" : "#111827";
  return section(
    [
      column([
        heading(plan.cta.heading, { size: "h2", color: onAccent, fontSize: 32, weight: "700", font: d.headingFont }),
        text(plan.cta.text, { color: softText(d.accent), fontSize: 17, font: d.bodyFont }),
        spacer(12),
        button(plan.cta.ctaText, plan.cta.ctaUrl, { bg: btnBg, size: "xl" }), // metin btnBg'ye göre otomatik
      ]),
    ],
    { background_background: "classic", background_color: d.accent, padding: gap(72, 72), content_width: "boxed" },
  );
}

function aboutSnippetSection(plan: StorePlan, d: StoreDesign): ElNode {
  return section(
    [column([heading(plan.about.heading, { size: "h2", color: d.text, fontSize: 28, weight: "700", font: d.headingFont }), text(plan.about.body, { color: d.text, fontSize: 16, font: d.bodyFont })], { _column_size: 80 })],
    { background_background: "classic", background_color: d.bg, padding: gap(64, 64), content_width: "boxed" },
  );
}

function faqSection(faq: { q: string; a: string }[], d: StoreDesign): ElNode {
  const accordion = widget("accordion", {
    tabs: faq.slice(0, 8).map((f) => ({ tab_title: f.q, tab_content: `<p>${escHtml(f.a)}</p>` })),
    title_color: d.text,
  });
  return section(
    [column([heading("Sık Sorulan Sorular", { size: "h2", color: d.text, fontSize: 28, weight: "700", font: d.headingFont }), spacer(8), accordion], { _column_size: 90 })],
    { background_background: "classic", background_color: "#ffffff", padding: gap(56, 56), content_width: "boxed" },
  );
}

/* ------------------------------------------------------------------ public API */

/**
 * Satışa hazır ana sayfa layout'u (Elementor _elementor_data dizisi).
 * Sıra: Hero → USP şeridi → ürün blokları (dönüşümlü arka plan) → kategori/hakkımızda → CTA bandı.
 */
export function buildHomepage(plan: StorePlan, design: StoreDesign): ElNode[] {
  const sections: ElNode[] = [heroSection(plan, design)];
  if (plan.usps?.length) sections.push(uspSection(plan.usps, design));

  const blocks = plan.productBlocks?.length ? plan.productBlocks : [{ heading: "Çok Satanlar", shortcode: '[products limit="8" columns="4" orderby="popularity"]' }];
  blocks.forEach((b, i) => sections.push(productBlockSection(b.heading, b.shortcode, design, i % 2 === 0 ? "#ffffff" : design.bg)));

  sections.push(aboutSnippetSection(plan, design));
  if (plan.faq?.length) sections.push(faqSection(plan.faq, design));
  sections.push(ctaBandSection(plan, design));
  return sections;
}

/** Basit tek-bölüm landing (koleksiyon/kategori sayfası): başlık + açıklama + ürün shortcode. */
export function buildCollectionPage(headingText: string, intro: string, sc: string, design: StoreDesign): ElNode[] {
  return [
    section([column([heading(headingText, { size: "h1", color: "#ffffff", fontSize: 40, weight: "700", font: design.headingFont }), text(intro, { color: "#ffffffcc", fontSize: 17, font: design.bodyFont })])], {
      background_background: "classic",
      background_color: design.primary,
      padding: gap(72, 72),
    }),
    productBlockSection("Ürünler", sc, design, "#ffffff"),
  ];
}

/** id sayaç sıfırla (test/deterministiklik için — üretimde gerek yok). */
export function _resetElementorSeq(): void {
  _seq = 0;
}
