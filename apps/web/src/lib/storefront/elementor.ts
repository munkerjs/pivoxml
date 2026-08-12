// Elementor _elementor_data üreteci — saf-REST ile satışa hazır ana sayfa/landing üretir.
// Yalnız ÜCRETSİZ core Elementor widget'ları + ürün ızgarası için WooCommerce shortcode kullanır
// (Elementor Pro/ProElements Woo widget'larına bağımlı DEĞİL → her kurulumda render eder).
//
// Çıktı: plugin'in POST /velocity/v1/page ucuna `elementor_data` olarak geçilecek section dizisi.
import type { HomeBlockKey, PromoBanner, StoreCompany, StoreDesign, StorePlan, StoreProductBlock, StoreUsp } from "./types";
import { normalizeHomeLayout } from "./design";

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

/* ------------------------------------------------- raw HTML / harita / form / WhatsApp
 * Elementor'un ÜCRETSİZ "html" core widget'ı ham HTML gömer → Google Haritalar iframe'i,
 * gömülü iletişim formu ve WhatsApp butonu Pro/ProElements'e BAĞIMLI OLMADAN her kurulumda
 * render eder (bu dosyanın "yalnız ücretsiz core" felsefesiyle uyumlu). */

/** Ham HTML gömen core "html" widget'ı. İçerik güvenliğinden ÇAĞIRAN sorumlu (escHtml/encode). */
function html(innerHtml: string): ElNode {
  return widget("html", { html: innerHtml });
}

/** Inline stildeki renkleri XSS/attribute-injection'a karşı güvene al: yalnız #hex kabul, yoksa fallback. */
function safeColor(c: string | undefined, fallback: string): string {
  return c && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : fallback;
}

/** Kompakt inline-SVG ikon (Font Awesome yüklü olmasa da görünür → html widget içinde güvenli). */
const SVG_ICONS: Record<string, string> = {
  location: "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z",
  clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5h-2v6l5.2 3.1 1-1.7-4.2-2.5z",
  phone: "M6.62 10.79a15.53 15.53 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24 11.36 11.36 0 0 0 3.57.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1 11.36 11.36 0 0 0 .57 3.57 1 1 0 0 1-.24 1.02z",
  mail: "M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5z",
  instagram: "M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23-.06-1.27-.07-1.65-.07-4.85s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41 1.27-.06 1.65-.07 4.85-.07zm0 3.68a6.16 6.16 0 1 0 0 12.32 6.16 6.16 0 0 0 0-12.32zm0 10.16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm7.85-10.4a1.44 1.44 0 1 1-2.88 0 1.44 1.44 0 0 1 2.88 0z",
  facebook: "M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z",
  x: "M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.46l8.6-9.83L0 1.15h7.59l5.24 6.93 6.07-6.93zm-1.29 19.5h2.04L6.49 3.24H4.3z",
  youtube: "M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.51A3.02 3.02 0 0 0 .5 6.2C0 8.08 0 12 0 12s0 3.92.5 5.8a3.02 3.02 0 0 0 2.12 2.14c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14C24 15.92 24 12 24 12s0-3.92-.5-5.8zM9.55 15.57V8.43L15.82 12z",
  tiktok: "M16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.08-.14 1.62.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
  whatsapp: "M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.44-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.35zM12.05 22h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.89 9.88zm8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.14 1.59 5.95L.06 24l6.31-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.9a11.82 11.82 0 0 0-3.48-8.41z",
};
function svgIcon(key: string): string {
  const p = SVG_ICONS[key];
  return p ? `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${p}"/></svg>` : "";
}

/** Google Haritalar EMBED iframe'i — API anahtarı GEREKTİRMEZ; sorgu encodeURIComponent'ten geçer,
 *  iframe src'i yalnız google.com/maps'e sabit. */
function googleMap(query: string, height = 440): ElNode {
  const q = encodeURIComponent(String(query).trim());
  const src = `https://www.google.com/maps?q=${q}&z=15&output=embed`;
  return html(
    `<iframe title="Harita" src="${src}" width="100%" height="${height}" ` +
      `style="border:0;display:block;border-radius:14px" loading="lazy" ` +
      `referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>`,
  );
}

/** WhatsApp kayan destek butonu (wa.me/<sadece rakam>). Numara boşsa null → çağıran atlar. */
function whatsappButton(number: string | undefined, label: string): ElNode | null {
  let digits = String(number ?? "").replace(/\D/g, "");
  if (!digits) return null;
  // wa.me ülke kodlu numara ister. TR yerel formatlarını normalize et:
  digits = digits.replace(/^00/, "");            // 0090… → 90…
  if (digits.startsWith("90")) { /* zaten ülke kodlu */ }
  else if (digits.startsWith("0")) digits = "90" + digits.slice(1); // 0555… → 90555…
  else if (digits.length === 10) digits = "90" + digits;            // 555… (10 hane) → 90555…
  const href = `https://wa.me/${digits}`;
  return html(
    `<a href="${href}" target="_blank" rel="noopener nofollow" aria-label="${escHtml(label)}" ` +
      `style="position:fixed;right:20px;bottom:20px;z-index:9999;display:inline-flex;align-items:center;` +
      `gap:10px;background:#25D366;color:#fff;padding:12px 18px;border-radius:999px;` +
      `box-shadow:0 8px 24px rgba(0,0,0,.18);font-weight:700;text-decoration:none;font-family:inherit;line-height:1">` +
      `<span style="width:24px;height:24px;display:inline-flex">${svgIcon("whatsapp")}</span>` +
      `<span>${escHtml(label)}</span></a>`,
  );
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

/**
 * Hero SLIDER (2+ görsel) — velocity-slider widget'ı emit eder. Metin/buton tüm slaytlarda ORTAK
 * (görseller aynı hero'nun varyasyonları). Tek görselde heroSection kullanılır.
 */
function heroSliderSection(plan: StorePlan, d: StoreDesign): ElNode {
  const imgs = plan.hero.images ?? [];
  const slides = imgs.map((im) => ({
    _id: eid(),
    image: { url: im.url, id: im.mediaId ?? "" },
    eyebrow: "",
    heading: plan.hero.heading,
    text: plan.hero.sub,
    button_text: plan.hero.ctaText,
    button_link: { url: plan.hero.ctaUrl, is_external: "", nofollow: "" },
  }));
  return section(
    [column([widget("velocity-slider", {
      slides,
      overlay: "yes",
      halign: "left",
      valign: "middle",
      autoplay: "yes",
      interval: 5000,
      arrows: "yes",
      dots: "yes",
    })])],
    { background_background: "classic", background_color: d.primary, padding: gap(0, 0), content_width: "boxed" },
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

/**
 * 3'lü promo banner şeridi (hero altında — ekran görüntüsündeki gibi). Her banner: arka plan görseli +
 * kategori linkli "Ürünleri İncele" butonu. overlay modunda başlık/alt-metin görselin ÜSTÜNE bindirilir
 * (okunurluk için ProElements column overlay); embed modunda metin görsele gömülü olduğundan üstüne yazı basılmaz.
 * Bloğu content-yüksekliği ayakta tutar (spacer) → min_height honor edilmese de görsel görünür.
 */
function promoBannerSection(banners: PromoBanner[], d: StoreDesign): ElNode {
  const list = banners.slice(0, 3).filter((b) => (b.image && b.image.trim()) || (b.heading && b.heading.trim()));
  const size = Math.floor(100 / Math.max(1, list.length));
  const cols = list.map((b) => {
    const items: ElNode[] = [];
    if (b.textMode === "overlay") {
      if (b.heading?.trim()) items.push(heading(b.heading, { size: "h3", color: "#ffffff", align: "left", fontSize: 26, weight: "800", font: d.headingFont }));
      if (b.sub?.trim()) items.push(text(b.sub, { color: "#ffffffe6", align: "left", fontSize: 14, font: d.bodyFont }));
    }
    // Buton tema CSS'iyle (.vst-promo-tile) tile'ın alt-soluna SABİTLENİR (absolute) → eşit-yükseklik
    // esnemesinde kaymaz; metin üstte akar. Spacer'a gerek yok.
    items.push(button(b.ctaText?.trim() || "Ürünleri İncele", b.ctaUrl?.trim() || "#", { bg: d.accent, size: "md", align: "left" }));

    const s: Record<string, unknown> = {
      _column_size: size,
      _inline_size: size,
      _css_classes: "vst-promo-tile",
      background_background: "classic",
      background_size: "cover",
      background_position: "center center",
      border_radius: radius(16),
      min_height: px(360),
      padding: gap(28, 28, 28, 28),
    };
    if (b.image?.trim()) s.background_image = { url: b.image, id: b.imageMediaId ?? "" };
    if (b.textMode === "overlay") {
      s.background_overlay_background = "classic";
      s.background_overlay_color = "#000000";
      s.background_overlay_opacity = { unit: "px", size: 0.34, sizes: [] };
      s.background_overlay_border_radius = radius(16);
    }
    return column(items, s);
  });
  return section(cols, { background_background: "classic", background_color: "#f3f4f6", padding: gap(40, 40), gap: "extended", content_width: "boxed" });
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

/** Kategori şeridi bandı: kategorilere yönlendiren tanıtım (başlık + metin + buton). primary zeminli, CTA'dan ayrışır. */
function categoryBandSection(band: { heading: string; text: string; ctaText: string; ctaUrl: string }, d: StoreDesign): ElNode {
  const onPrimary = contrastText(d.primary);
  const btnBg = onPrimary === "#ffffff" ? "#ffffff" : "#111827";
  return section(
    [
      column([
        heading(band.heading, { size: "h2", color: onPrimary, fontSize: 30, weight: "700", font: d.headingFont }),
        text(band.text, { color: softText(d.primary), fontSize: 16, font: d.bodyFont }),
        spacer(12),
        button(band.ctaText || "Kategorileri Keşfet", band.ctaUrl || "/magaza", { bg: btnBg, size: "lg" }),
      ], { _column_size: 80 }),
    ],
    { background_background: "classic", background_color: d.primary, padding: gap(60, 60), content_width: "boxed" },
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

/* ---------------------------------------------------- iletişim sayfası (bilgi kartı + form) */

type ContactLabels = {
  pageTitle: string; subtitle: string; formTitle: string;
  address: string; hours: string; phone: string; email: string; follow: string; defaultHours: string;
  fName: string; fEmail: string; fPhone: string; fSubject: string; fMessage: string; kvkk: string; submit: string; waLabel: string;
};

/** Dil paketi — en azından tr/en (WP locale prefix'ine göre). Diğer diller güvenli TR'a düşer. */
function contactLabels(language?: string): ContactLabels {
  // tr_* → Türkçe; diğer TÜM diller (en/de/fr/ru/ar) → İngilizce (evrensel yedek, Türkçe sızmaz).
  const en = !String(language ?? "tr").toLowerCase().startsWith("tr");
  return en
    ? {
        pageTitle: "Get in Touch", subtitle: "Reach us through the channels below, or fill in the form and we'll get back to you.",
        formTitle: "Send Us a Message", address: "Address", hours: "Working Hours", phone: "Phone", email: "Email", follow: "Follow Us",
        defaultHours: "Mon–Fri 09:00 – 18:00", fName: "Full Name", fEmail: "Email", fPhone: "Phone", fSubject: "Subject", fMessage: "Your Message",
        kvkk: "I have read and accept the privacy policy on the processing of my personal data.", submit: "Send", waLabel: "WhatsApp Support",
      }
    : {
        pageTitle: "Bize Ulaşın", subtitle: "Sorularınız için aşağıdaki kanallardan bize ulaşabilir ya da formu doldurabilirsiniz.",
        formTitle: "Bize Yazın", address: "Adres", hours: "Çalışma Saatleri", phone: "Telefon", email: "E-posta", follow: "Bizi Takip Edin",
        defaultHours: "Hafta içi 09:00 – 18:00", fName: "Ad Soyad", fEmail: "E-posta", fPhone: "Telefon", fSubject: "Konu", fMessage: "Mesajınız",
        kvkk: "Kişisel verilerimin işlenmesine ilişkin aydınlatma metnini okudum ve kabul ediyorum.", submit: "Gönder", waLabel: "WhatsApp Destek",
      };
}

/** Sol sütun bilgi kartı (html widget): adres · mesai · telefon(tel:) · e-posta(mailto:) · sosyal ikonlar. */
function contactInfoCard(company: StoreCompany, t: ContactLabels, primary: string, hoursOverride?: string, social?: { type: string; url: string }[]): ElNode {
  const onPrimary = contrastText(primary);
  const item = (iconKey: string, label: string, valueHtml: string) =>
    `<div class="vlc-item"><span class="vlc-ico">${svgIcon(iconKey)}</span><div><p class="vlc-lbl">${escHtml(label)}</p><p class="vlc-val">${valueHtml}</p></div></div>`;

  const rows: string[] = [];
  const addr = [company.address, company.city].filter(Boolean).map((v) => escHtml(String(v))).join(", ");
  if (addr) rows.push(item("location", t.address, addr));
  rows.push(item("clock", t.hours, escHtml(hoursOverride || t.defaultHours)));
  if (company.phone) {
    const tel = String(company.phone).replace(/[^\d+]/g, "");
    rows.push(item("phone", t.phone, `<a href="tel:${escHtml(tel)}">${escHtml(company.phone)}</a>`));
  }
  if (company.email) rows.push(item("mail", t.email, `<a href="mailto:${escHtml(company.email)}">${escHtml(company.email)}</a>`));

  // Sosyal ikonlar — yalnız tanıdığımız türler (bilinmeyen atlanır); href kaçışlı.
  const socialLinks = (social ?? []).filter((s) => SVG_ICONS[s.type] && s.url).map((s) =>
    `<a href="${escHtml(s.url)}" target="_blank" rel="noopener nofollow" aria-label="${escHtml(s.type)}">${svgIcon(s.type)}</a>`,
  );
  const socialBlock = socialLinks.length
    ? `<div><p class="vlc-lbl">${escHtml(t.follow)}</p><div class="vlc-social">${socialLinks.join("")}</div></div>`
    : "";

  const css =
    `.vlc-ic{display:grid;gap:18px;background:#f8fafc;border:1px solid #eef2f7;border-radius:16px;padding:26px;font-family:inherit}` +
    `.vlc-ic .vlc-item{display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:start}` +
    `.vlc-ic .vlc-ico{width:44px;height:44px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:12px;background:${primary};color:${onPrimary}}` +
    `.vlc-ic .vlc-ico svg{width:20px;height:20px}` +
    `.vlc-ic .vlc-lbl{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#6b7280;font-weight:700;margin:0 0 4px}` +
    `.vlc-ic .vlc-val{color:#111827;font-size:15px;line-height:1.55;margin:0}` +
    `.vlc-ic .vlc-val a{color:inherit;text-decoration:none}.vlc-ic .vlc-val a:hover{text-decoration:underline}` +
    `.vlc-ic .vlc-social{display:flex;gap:10px;flex-wrap:wrap;margin-top:2px}` +
    `.vlc-ic .vlc-social a{width:40px;height:40px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:${primary};color:${onPrimary};text-decoration:none}` +
    `.vlc-ic .vlc-social a svg{width:18px;height:18px}`;
  return html(`<style>${css}</style><div class="vlc-ic">${rows.join("")}${socialBlock}</div>`);
}

/** YEDEK (varsayılan) form: gömülü html mailto formu — Pro/SMTP GEREKTİRMEZ, her kurulumda render eder. */
function htmlContactForm(t: ContactLabels, email: string, accent: string, onAccent: string): ElNode {
  const to = escHtml(String(email || "").replace(/[^\w.@+-]/g, ""));
  const css =
    `.vlc-cf{display:grid;gap:14px;font-family:inherit}` +
    `.vlc-cf .vlc-row{display:grid;grid-template-columns:1fr 1fr;gap:14px}` +
    `@media(max-width:600px){.vlc-cf .vlc-row{grid-template-columns:1fr}}` +
    `.vlc-cf label{display:grid;gap:6px;font-size:14px;font-weight:600;color:#374151}` +
    `.vlc-cf input,.vlc-cf textarea{width:100%;padding:12px 14px;border:1px solid #d1d5db;border-radius:10px;font:inherit;font-weight:400;color:#111827;background:#fff}` +
    `.vlc-cf input:focus,.vlc-cf textarea:focus{outline:none;border-color:${accent};box-shadow:0 0 0 3px rgba(0,0,0,.06)}` +
    `.vlc-cf .vlc-kvkk{display:grid;grid-template-columns:auto 1fr;align-items:start;gap:10px;font-weight:400;font-size:13px;color:#6b7280}` +
    `.vlc-cf .vlc-kvkk input{width:auto;margin-top:3px}` +
    `.vlc-cf button{justify-self:start;background:${accent};color:${onAccent};border:0;padding:13px 32px;border-radius:10px;font:inherit;font-weight:700;cursor:pointer}` +
    `.vlc-cf button:hover{opacity:.92}`;
  const form =
    `<form class="vlc-cf" action="mailto:${to}" method="post" enctype="text/plain">` +
    `<div class="vlc-row">` +
    `<label>${t.fName}<input type="text" name="${t.fName}" required></label>` +
    `<label>${t.fEmail}<input type="email" name="${t.fEmail}" required></label>` +
    `</div><div class="vlc-row">` +
    `<label>${t.fPhone}<input type="tel" name="${t.fPhone}"></label>` +
    `<label>${t.fSubject}<input type="text" name="${t.fSubject}"></label>` +
    `</div>` +
    `<label>${t.fMessage}<textarea name="${t.fMessage}" rows="5" required></textarea></label>` +
    `<label class="vlc-kvkk"><input type="checkbox" required> ${t.kvkk}</label>` +
    `<button type="submit">${t.submit}</button></form>`;
  return html(`<style>${css}</style>${form}`);
}

/** İSTEĞE BAĞLI: Elementor Pro "form" widget'ı (schema-uyumlu). Yalnız Pro/ProElements aktifken
 *  render eder; aktif değilse widget boş kalır → varsayılan htmlContactForm tercih edilir. */
function proContactForm(t: ContactLabels, email: string, accent: string, onAccent: string): ElNode {
  const field = (id: string, label: string, type: string, width: string, required: boolean, extra: Record<string, unknown> = {}) => ({
    custom_id: id, field_type: type, field_label: label, placeholder: label, width, required: required ? "true" : "", _id: eid(), ...extra,
  });
  return widget("form", {
    form_name: "İletişim",
    form_fields: [
      field("name", t.fName, "text", "50", true),
      field("email", t.fEmail, "email", "50", true),
      field("phone", t.fPhone, "tel", "50", false),
      field("subject", t.fSubject, "text", "50", false),
      field("message", t.fMessage, "textarea", "100", true, { rows: 5 }),
      field("kvkk", t.kvkk, "acceptance", "100", true, { acceptance_text: t.kvkk }),
    ],
    button_text: t.submit,
    button_size: "md",
    button_background_color: accent,
    button_text_color: onAccent,
    submit_actions: ["email"],
    email_to: email,
    email_subject: t.formTitle,
    email_content: "[all-fields]",
    email_from: email,
    email_reply_to: '[field id="email"]',
  });
}

/* ------------------------------------------------- ana sayfa ürün vitrini (carousel shortcode)
 * Ana sayfada ürün blokları eklentinin `[velocity_carousel]` shortcode'u ile basılır: seçili
 * ürünler yatay kayan bir şeritte (masaüstü 6 / tablet 3 / mobil 2). Shortcode kendi başlığını
 * ve tema ürün kartlarını render eder; Elementor'da tek bir "shortcode" widget'ı olarak düzenlenir. */

/** Shortcode attribute değerini güvene al: köşeli ayraç/tırnak shortcode ayrıştırıcısını bozar. */
function scAttr(v: string): string {
  return String(v).replace(/[[\]"]/g, "").replace(/\s+/g, " ").trim();
}

/** Ana sayfa ürün bloğunu `[velocity_carousel]` shortcode'una çevir (mevcut source/limit korunur). */
function carouselShortcodeFrom(block: StoreProductBlock): string {
  const sc = String(block.shortcode || "");
  // Kaynak eşlemesi: WooCommerce shortcode adı/parametresi → carousel source.
  let source: "best_selling" | "recent" | "featured" | "sale" | "ids" = "best_selling";
  if (block.productIds?.length) source = "ids";
  else if (/best_selling_products/.test(sc) || /orderby=["']?popularity/.test(sc)) source = "best_selling";
  else if (/recent_products/.test(sc) || /orderby=["']?date/.test(sc)) source = "recent";
  else if (/featured_products/.test(sc) || /\bfeatured=["']?(true|1|yes)/.test(sc)) source = "featured";
  else if (/sale_products/.test(sc) || /\bon_sale=["']?(true|1|yes)/.test(sc)) source = "sale";
  else if (/\bids=["']/.test(sc)) source = "ids";

  // Limit korunur (varsa); sütun HER ZAMAN 6 (masaüstü vitrin yoğunluğu — CSS 6/3/2 uygular).
  const limitMatch = sc.match(/\blimit=["']?(\d+)/);
  const limit = limitMatch ? Math.max(1, Math.min(48, parseInt(limitMatch[1], 10))) : 12;

  const parts = [`title="${scAttr(block.heading || "")}"`, `source="${source}"`, `limit="${limit}"`, `columns="6"`];
  if (source === "ids") {
    const raw = block.productIds?.length ? block.productIds : (sc.match(/\bids=["']([\d,\s]+)["']/)?.[1] ?? "").split(",");
    const ids = raw.map((x) => String(x).trim()).filter((x) => /^\d+$/.test(x));
    parts.push(`ids="${ids.join(",")}"`);
  }
  return `[velocity_carousel ${parts.join(" ")}]`;
}

/** Ana sayfa ürün vitrini bölümü — carousel shortcode (kendi başlığını + kartlarını render eder). */
function carouselBlockSection(block: StoreProductBlock, d: StoreDesign, bg: string): ElNode {
  return section([column([shortcode(carouselShortcodeFrom(block))])], {
    background_background: "classic",
    background_color: bg,
    padding: gap(64, 64),
    content_width: "boxed",
  });
}

/* ------------------------------------------------------------------ public API */

/**
 * Satışa hazır ana sayfa layout'u (Elementor _elementor_data dizisi).
 * Sıra: Hero → USP şeridi → ürün vitrinleri (carousel, dönüşümlü arka plan) → kategori/hakkımızda → CTA bandı.
 */
export function buildHomepage(plan: StorePlan, design: StoreDesign): ElNode[] {
  // Blok düzeni (sıralı + aç-kapa). Kaydedilmiş düzen yoksa varsayılan kanonik sıra + hepsi açık.
  const layout = normalizeHomeLayout(plan.homepageLayout);
  const productBlocks = plan.productBlocks?.length ? plan.productBlocks : [{ heading: "Çok Satanlar", shortcode: '[products limit="8" columns="4" orderby="popularity"]' }];
  const hasPromo = plan.promoBanners?.some((b) => (b.image && b.image.trim()) || (b.heading && b.heading.trim()));
  const builders: Record<HomeBlockKey, () => ElNode[]> = {
    hero: () => [(plan.hero.images && plan.hero.images.length >= 2) ? heroSliderSection(plan, design) : heroSection(plan, design)],
    usp: () => (plan.usps?.length ? [uspSection(plan.usps, design)] : []),
    promo: () => (hasPromo ? [promoBannerSection(plan.promoBanners!, design)] : []),
    category: () => (plan.categoryBand && plan.categoryBand.heading?.trim() ? [categoryBandSection(plan.categoryBand, design)] : []),
    products: () => productBlocks.map((b, i) => carouselBlockSection(b, design, i % 2 === 0 ? "#ffffff" : design.bg)),
    about: () => [aboutSnippetSection(plan, design)],
    faq: () => (plan.faq?.length ? [faqSection(plan.faq, design)] : []),
    cta: () => [ctaBandSection(plan, design)],
  };
  const sections: ElNode[] = [];
  for (const row of layout) {
    if (row.enabled) sections.push(...builders[row.key]());
  }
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

/** buildContactPage opsiyonları — hepsi opsiyonel; design yoksa nötr renk kullanılır. */
export interface ContactPageOptions {
  /** WP locale (tr_TR, en_US, ...) — etiket dili. Varsayılan TR. */
  language?: string;
  /** Marka renkleri (buton/ikon accent). Yoksa nötr koyu (#111827). */
  design?: StoreDesign;
  /** Footer sosyal bağlantıları (StoreFooter.social) — bilgi kartında ikon olarak gösterilir. */
  social?: { type: string; url: string }[];
  /** Mesai saatleri metni. Verilmezse dile göre sabit ("Hafta içi 09:00 – 18:00"). */
  hours?: string;
  /** true → Elementor Pro "form" widget'ı kullan (yalnız Pro aktif kurulumlarda). Varsayılan false = güvenli html form. */
  proForm?: boolean;
}

/**
 * İletişim sayfası (Elementor _elementor_data): SOL sütun bilgi kartı + SAĞ sütun form,
 * EN ALTTA tam-genişlik Google Haritalar, (whatsapp varsa) kayan WhatsApp destek butonu.
 * Harita sorgusu: company.mapQuery ?? (adres + şehir). Form varsayılan olarak Pro'ya bağımlı
 * OLMAYAN html mailto formudur (opts.proForm ile Pro form widget'ına geçilebilir).
 */
export function buildContactPage(company: StoreCompany, opts: ContactPageOptions = {}): ElNode[] {
  const t = contactLabels(opts.language);
  const d = opts.design;
  // Marka rengi varsa buton/ikonlarda kullan; yoksa nötr koyu.
  const accent = safeColor(d?.accent, "#111827");
  const primary = safeColor(d?.primary, "#111827");
  const onAccent = contrastText(accent);
  const headColor = safeColor(d?.text, "#111827");

  const formWidget = opts.proForm ? proContactForm(t, company.email, accent, onAccent) : htmlContactForm(t, company.email, accent, onAccent);

  const twoCol = section(
    [
      // Sol: başlık + alt-metin + bilgi kartı
      column(
        [
          heading(t.pageTitle, { size: "h2", align: "left", color: headColor, fontSize: 34, weight: "700", font: d?.headingFont }),
          text(t.subtitle, { align: "left", color: "#6b7280", fontSize: 16, font: d?.bodyFont }),
          spacer(8),
          contactInfoCard(company, t, primary, opts.hours, opts.social),
        ],
        { _column_size: 42, _inline_size: 42 },
      ),
      // Sağ: form başlığı + form
      column(
        [
          heading(t.formTitle, { size: "h3", align: "left", color: headColor, fontSize: 24, weight: "700", font: d?.headingFont }),
          spacer(8),
          formWidget,
        ],
        { _column_size: 58, _inline_size: 58 },
      ),
    ],
    { background_background: "classic", background_color: "#ffffff", padding: gap(72, 64), content_width: "boxed", gap: "extended" },
  );

  const out: ElNode[] = [twoCol];

  // Harita: mapQuery ?? adres+şehir. Hiçbiri yoksa harita basma.
  const mapQuery = (company.mapQuery || [company.address, company.city].filter(Boolean).join(", ")).trim();
  if (mapQuery) {
    out.push(section([column([googleMap(mapQuery)])], { background_background: "classic", background_color: "#ffffff", padding: gap(0, 72), content_width: "boxed" }));
  }

  // WhatsApp kayan destek butonu (company.whatsapp doluysa).
  const wa = whatsappButton(company.whatsapp, t.waLabel);
  if (wa) out.push(section([column([wa])], { padding: gap(0, 0) }));

  return out;
}

/** id sayaç sıfırla (test/deterministiklik için — üretimde gerek yok). */
export function _resetElementorSeq(): void {
  _seq = 0;
}
