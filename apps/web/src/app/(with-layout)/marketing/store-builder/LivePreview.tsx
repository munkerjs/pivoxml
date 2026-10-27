"use client";
import React from "react";
import { Search, ShoppingCart, Star, User, Heart, Menu, ChevronDown, Camera, ThumbsUp, Play, AtSign, MessageCircle, Music2 } from "lucide-react";
import type { StoreBlueprint, HomeBlockKey } from "@/lib/storefront/types";
import { factUsps } from "@/lib/storefront/merchantFacts";
import { normalizeHomeLayout } from "@/lib/storefront/design";
import { DEFAULT_CARD } from "@/lib/storefront/types";

/* Sosyal ağ → lucide ikonu (gerçek temanın topbar sosyal ikonları). Bu lucide sürümünde marka
   ikonları kaldırıldığı için en yakın genel ikonlar kullanılır. */
const SOCIAL_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  instagram: Camera, facebook: ThumbsUp, youtube: Play, x: AtSign, whatsapp: MessageCircle, tiktok: Music2,
};
/* Para birimi simgesi (sepet tutarı için). */
const CUR_SYMBOL: Record<string, string> = {
  TRY: "₺", USD: "$", EUR: "€", GBP: "£", RUB: "₽", SAR: "﷼", AED: "د.إ", AZN: "₼", UAH: "₴", CNY: "¥", JPY: "¥", CHF: "Fr",
};

/* Kontrast: arka plana göre okunur metin (WCAG relative luminance). */
function lum(hex: string): number {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const ch = (i: number) => parseInt(n.slice(i, i + 2), 16) / 255;
  const li = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return isNaN(ch(0)) ? 0 : 0.2126 * li(ch(0)) + 0.7152 * li(ch(2)) + 0.0722 * li(ch(4));
}
const onColor = (bg: string) => (/^#[0-9a-f]{3,8}$/i.test(bg) && lum(bg) > 0.42 ? "#111827" : "#ffffff");
const soft = (bg: string) => (onColor(bg) === "#111827" ? "#4b5563" : "#ffffffcc");

/** Google Fonts'u önizleme için yükle (SaaS uygulaması — CSP yok). */
function useGoogleFonts(heading: string, body: string) {
  React.useEffect(() => {
    const fams = [...new Set([heading, body])].filter(Boolean).map((f) => `family=${encodeURIComponent(f)}:wght@400;500;600;700`).join("&");
    if (!fams) return;
    const id = "vst-preview-fonts";
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) { link = document.createElement("link"); link.id = id; link.rel = "stylesheet"; document.head.appendChild(link); }
    link.href = `https://fonts.googleapis.com/css2?${fams}&display=swap`;
  }, [heading, body]);
}

/** Blueprint'ten anlık render olan mini ana sayfa önizlemesi (mobil/masaüstü). */
export function LivePreview({ bp, device = "desktop" }: { bp: StoreBlueprint; device?: "desktop" | "mobile" }) {
  const { design: d } = bp;
  // Avantaj yazılmadıysa sitede gerçek ayarlardan üretilecek güven şeridi önizlenir (merchantFacts).
  const p = bp.plan.usps?.length ? bp.plan : { ...bp.plan, usps: factUsps(bp) };
  useGoogleFonts(d.headingFont, d.bodyFont);
  const H = { fontFamily: `'${d.headingFont}', sans-serif` };
  const B = { fontFamily: `'${d.bodyFont}', sans-serif` };
  const accentTx = onColor(d.accent);
  const primaryTx = onColor(d.primary);
  const primarySoft = soft(d.primary);
  const mobile = device === "mobile";
  // Ana Sayfa Düzeni: blok görünürlüğü + sırası. Sıra CSS `order` ile (bloklar flex-col sarmalayıcıda).
  const homeLayout = normalizeHomeLayout(p.homepageLayout);
  const blkEnabled = (k: HomeBlockKey) => homeLayout.find((r) => r.key === k)?.enabled ?? true;
  const blkOrder = (k: HomeBlockKey) => { const i = homeLayout.findIndex((r) => r.key === k); return i < 0 ? 99 : i; };

  // Dil (basit tr/en) → topbar/menü etiketleri. Plan varsayılanı TR.
  // Siteye giden sayfalarla aynı kural (i18n.uiStrings): Türkçe değilse İngilizce.
  const tr = (bp.language ?? "tr").toLowerCase().startsWith("tr");
  const L = tr
    ? { cats: "Tüm Kategoriler", search: "Ürün ara...", account: "Hesabım",
        left: ["Sipariş Takip", "Hakkımızda", "İletişim"],
        right: ["İade ve İptal", "Ödeme & Teslimat", "Çerez Politikası"] }
    : { cats: "All Categories", search: "Search products", account: "My Account",
        left: ["Order Tracking", "About Us", "Contact"],
        right: ["Cancellation & Refund", "Payment & Delivery", "Cookie Policy"] };

  const menu = bp.header?.menu ?? [];
  // Kategori barı linkleri: kategori ağacının köklerinden (varsa), yoksa header menüsünden.
  const roots = (bp.categoryTree?.nodes ?? []).filter((n) => !n.parentKey).map((n) => n.name);
  const navLinks = (roots.length ? roots : menu.map((m) => m.title)).slice(0, 7);
  const social = (bp.footer?.social ?? []).filter((s) => s.url).slice(0, 4);
  const cartTotal = `${CUR_SYMBOL[bp.wc?.currency ?? "TRY"] ?? bp.wc?.currency ?? "₺"}0,00`;

  // Salt görsel arama kutusu (tema: 2px açık kenarlık + accent buton).
  const SearchBox = ({ full = false }: { full?: boolean }) => (
    <div className="flex items-stretch overflow-hidden rounded-lg" style={{ border: "2px solid #e5e7eb", background: "#fff", flex: full ? "1 1 100%" : "1 1 auto", maxWidth: full ? undefined : 620, minWidth: 0 }}>
      <span className="flex-1 truncate px-3.5 py-2.5 text-sm" style={{ color: "#9ca3af" }}>{L.search}</span>
      <span className="flex items-center px-4" style={{ background: d.accent, color: accentTx }}><Search className="size-4" /></span>
    </div>
  );

  return (
    <div className="mx-auto overflow-hidden rounded-xl border shadow-sm" style={{ background: d.bg, color: d.text, width: mobile ? 390 : "100%", ...B }}>
      {/* Header — gerçek Velocity Storefront teması (3 katman: topbar + ana satır + kategori barı) */}
      <div style={{ ...B }}>
        {/* 1) Topbar — mobilde gizli (tema ile aynı) */}
        {!mobile && (
          <div className="flex items-center justify-between gap-4 px-5 text-[12px]" style={{ background: d.primary, color: primaryTx, minHeight: 40 }}>
            <div className="flex items-center gap-5" style={{ color: primarySoft }}>
              {L.left.map((t, i) => <span key={i}>{t}</span>)}
            </div>
            <div className="flex items-center gap-5" style={{ color: primarySoft }}>
              {L.right.map((t, i) => <span key={i} className="hidden lg:inline">{t}</span>)}
              {social.length > 0 && (
                <span className="flex items-center gap-2.5">
                  {social.map((s, i) => { const Ic = SOCIAL_ICON[s.type] ?? AtSign; return <Ic key={i} className="size-3.5" />; })}
                </span>
              )}
            </div>
          </div>
        )}

        {/* 2) Ana satır — logo | büyük arama | hesap/favori/sepet */}
        <div className="border-b px-5 py-4" style={{ background: "#fff", borderColor: "#00000010" }}>
          {mobile ? (
            <>
              <div className="flex items-center gap-3">
                <Menu className="size-5" style={{ color: d.primary }} />
                {d.logoUrl ? <img src={d.logoUrl} alt="logo" className="h-6 object-contain" /> : <span className="text-lg font-extrabold" style={{ ...H, color: d.primary }}>{p.storeName || "Mağazam"}</span>}
                <div className="ml-auto flex items-center gap-4" style={{ color: d.primary }}>
                  <User className="size-5" /><Heart className="size-5" />
                  <span className="relative"><ShoppingCart className="size-5" /><span className="absolute -right-2 -top-2 flex size-4 items-center justify-center rounded-full text-[10px] font-bold" style={{ background: d.accent, color: accentTx }}>0</span></span>
                </div>
              </div>
              <div className="mt-3 flex"><SearchBox full /></div>
            </>
          ) : (
            <div className="flex items-center gap-6">
              {d.logoUrl ? <img src={d.logoUrl} alt="logo" className="h-9 shrink-0 object-contain" /> : <span className="shrink-0 text-2xl font-extrabold tracking-tight" style={{ ...H, color: d.primary }}>{p.storeName || "Mağazam"}</span>}
              <SearchBox />
              <div className="flex shrink-0 items-center gap-5" style={{ color: d.primary }}>
                <span className="flex items-center gap-1.5 text-[13px] font-semibold"><User className="size-5" /><span className="hidden 2xl:inline">{L.account}</span></span>
                <Heart className="size-5" />
                <span className="flex items-center gap-1.5">
                  <span className="relative"><ShoppingCart className="size-5" /><span className="absolute -right-2 -top-2 flex size-[18px] items-center justify-center rounded-full text-[10px] font-bold" style={{ background: d.accent, color: accentTx }}>0</span></span>
                  <span className="text-[13px] font-bold">{cartTotal}</span>
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 3) Kategori barı — mobilde gizli; SOL accent "Tüm Kategoriler" + SAĞ menü linkleri */}
        {!mobile && (
          <div className="flex items-stretch" style={{ background: "#fff", borderBottom: "1px solid #00000010" }}>
            <span className="flex items-center gap-2.5 px-5 py-3.5 text-sm font-bold" style={{ background: d.accent, color: accentTx, minWidth: 230 }}>
              <Menu className="size-4" /><span className="flex-1">{L.cats}</span><ChevronDown className="size-4" />
            </span>
            <nav className="flex flex-1 items-center gap-7 overflow-hidden px-6 text-[13px] font-bold" style={{ color: d.primary }}>
              {navLinks.map((t, i) => <span key={i} className="whitespace-nowrap">{t}</span>)}
            </nav>
          </div>
        )}
      </div>

      {/* Ana sayfa blokları — Ana Sayfa Düzeni sırasına (CSS order) + görünürlüğüne göre */}
      <div className="flex flex-col">
      {/* Hero */}
      <div className="relative px-6 py-12 text-center" style={{ order: blkOrder("hero"), display: blkEnabled("hero") ? undefined : "none", background: (p.hero.image || p.hero.images?.[0]?.url) ? undefined : d.primary }}>
        {(p.hero.image || p.hero.images?.[0]?.url) && (
          <>
            <img src={p.hero.image || p.hero.images?.[0]?.url} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${(p.hero.overlay ?? 45) / 100})` }} />
            {(p.hero.images?.length ?? 0) >= 2 && <span className="absolute right-2 top-2 rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-white">Slider · {p.hero.images!.length}</span>}
          </>
        )}
        <div className="relative">
          <h1 className="mx-auto max-w-md text-2xl font-bold leading-tight" style={{ ...H, color: (p.hero.image || p.hero.images?.[0]?.url) ? "#fff" : primaryTx }}>{p.hero.heading || "Kampanya Başlığı"}</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm" style={{ color: (p.hero.image || p.hero.images?.[0]?.url) ? "#ffffffcc" : soft(d.primary) }}>{p.hero.sub || "Alt başlık metni burada görünür."}</p>
          <button className="mt-5 rounded-lg px-5 py-2.5 text-sm font-semibold" style={{ background: d.accent, color: accentTx }}>{p.hero.ctaText || "Alışverişe Başla"}</button>
        </div>
      </div>

      {/* USP */}
      {p.usps.length > 0 && (
        <div className="grid gap-3 px-6 py-6" style={{ order: blkOrder("usp"), display: blkEnabled("usp") ? undefined : "none", gridTemplateColumns: `repeat(${Math.min(mobile ? 1 : 4, p.usps.length)}, 1fr)`, background: "#fff" }}>
          {p.usps.slice(0, mobile ? 2 : 4).map((u, i) => (
            <div key={i} className="text-center">
              <div className="mx-auto mb-1 flex size-9 items-center justify-center rounded-full" style={{ background: d.accent + "22", color: d.accent }}><Star className="size-4" /></div>
              <div className="text-xs font-semibold" style={{ ...H }}>{u.title}</div>
              <div className="text-[11px]" style={{ color: "#6b7280" }}>{u.text}</div>
            </div>
          ))}
        </div>
      )}

      {/* Promo bannerlar (3'lü şerit) — hero altında; en az bir bannerda görsel/başlık varsa */}
      {(p.promoBanners ?? []).some((b) => b.image || b.heading) && (
        <div className="grid gap-3 px-6 py-6" style={{ order: blkOrder("promo"), display: blkEnabled("promo") ? undefined : "none", gridTemplateColumns: `repeat(${mobile ? 1 : Math.min(3, (p.promoBanners ?? []).filter((b) => b.image || b.heading).length)}, 1fr)`, background: "#f3f4f6" }}>
          {(p.promoBanners ?? []).filter((b) => b.image || b.heading).slice(0, 3).map((b, i) => (
            <div key={i} className="relative flex min-h-[130px] flex-col justify-between overflow-hidden rounded-xl p-3" style={{ background: b.image ? undefined : d.primary }}>
              {b.image && <img src={b.image} alt="" className="absolute inset-0 size-full object-cover" />}
              {b.image && b.textMode === "overlay" && <div className="absolute inset-0" style={{ background: "rgba(0,0,0,.34)" }} />}
              <div className="relative">
                {b.textMode === "overlay" && b.heading && <div className="text-sm font-extrabold leading-tight text-white" style={{ ...H }}>{b.heading}</div>}
                {b.textMode === "overlay" && b.sub && <div className="text-[11px] text-white/90">{b.sub}</div>}
              </div>
              <button className="relative mt-2 self-start rounded-full px-3 py-1 text-[11px] font-semibold" style={{ background: d.accent, color: accentTx }}>{b.ctaText || "Ürünleri İncele"}</button>
            </div>
          ))}
        </div>
      )}

      {/* Ürün ızgarası — GERÇEK kart deseni (design.card). Tema vt_card_conf preset haritasını yansıtır. */}
      <div style={{ order: blkOrder("products"), display: blkEnabled("products") ? undefined : "none" }}>
        {(p.productBlocks.length ? p.productBlocks : [{ heading: "Çok Satanlar" }]).map((blk, bi) => (
        <div key={bi} className="px-6 py-6">
        <h2 className="mb-3 text-lg font-bold" style={{ ...H }}>{blk.heading || "Çok Satanlar"}</h2>
        {(() => {
          const card = d.card ?? DEFAULT_CARD;
          // Tema vt_card_conf presetleriyle aynı izlenim (önizleme küçük ölçek → pad orantılı).
          const CP: Record<string, { bg: string; border: string; shadow: string; radius: number; pad: number }> = {
            bordered: { bg: "#fff", border: "1px solid #e9ebee", shadow: "none", radius: 12, pad: 12 },
            shadow: { bg: "#fff", border: "1px solid transparent", shadow: "0 8px 24px rgba(0,0,0,.08)", radius: 12, pad: 12 },
            minimal: { bg: "transparent", border: "1px solid transparent", shadow: "none", radius: 8, pad: 6 },
            boxed: { bg: "#f5f6f7", border: "1px solid transparent", shadow: "none", radius: 12, pad: 12 },
          };
          const cp = CP[card.preset] ?? CP.bordered;
          const samples: [string, number][] = [["Örnek Ürün — kart görünümü önizlemesi", 128.52], ["Örnek Ürün — iki satırlık daha uzun ürün adı", 2419.20], ["Örnek Ürün — fiyat & buton yerleşimi", 2488.32], ["Örnek Ürün — dördüncü kart", 455.76]];
          const align = card.align === "center" ? "center" : "left";
          return (
            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${mobile ? 2 : 4}, 1fr)` }}>
              {samples.slice(0, mobile ? 2 : 4).map(([name, price], i) => (
                <div key={i} className="group flex flex-col transition-transform hover:-translate-y-0.5" style={{ background: cp.bg, border: cp.border, boxShadow: cp.shadow, borderRadius: cp.radius, padding: cp.pad, textAlign: align }}>
                  <div className="mb-2 flex aspect-square items-center justify-center overflow-hidden rounded-lg" style={{ background: "#f3f4f6" }}>
                    <div style={{ background: `linear-gradient(135deg, ${d.accent}, ${d.primary})`, borderRadius: 4, width: card.imageFit === "cover" ? "100%" : "70%", height: card.imageFit === "cover" ? "100%" : "48%" }} />
                  </div>
                  <div className="text-[11px] font-semibold leading-tight" style={{ color: d.text, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", minHeight: "2.6em" }}>{name}</div>
                  <div className="mt-auto pt-1.5 text-sm font-extrabold" style={{ color: d.accent }}>₺{price.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</div>
                  <button className={`mt-1.5 w-full rounded-md py-1.5 text-[11px] font-bold transition-opacity ${card.button === "hover" ? "opacity-0 group-hover:opacity-100" : "opacity-100"}`} style={{ background: d.accent, color: accentTx }}>{tr ? "Sepete Ekle" : "Add to Cart"}</button>
                </div>
              ))}
            </div>
          );
        })()}
        </div>
        ))}
      </div>

      {/* Kategori şeridi (categoryBand) — kategorilere yönlendiren tanıtım bandı, primary zeminli */}
      {p.categoryBand?.heading?.trim() && (
        <div className="px-6 py-10 text-center" style={{ order: blkOrder("category"), display: blkEnabled("category") ? undefined : "none", background: d.primary }}>
          <h2 className="text-xl font-bold" style={{ ...H, color: primaryTx }}>{p.categoryBand.heading}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm" style={{ color: primarySoft }}>{p.categoryBand.text}</p>
          <button className="mt-4 rounded-lg px-5 py-2.5 text-sm font-semibold" style={{ background: primaryTx === "#ffffff" ? "#fff" : "#111827", color: primaryTx === "#ffffff" ? d.primary : "#fff" }}>{p.categoryBand.ctaText || "Kategorileri Keşfet"}</button>
        </div>
      )}

      {/* Hakkımızda (özet) */}
      {p.about?.heading?.trim() && (
        <div className="px-6 py-8" style={{ order: blkOrder("about"), display: blkEnabled("about") ? undefined : "none", background: d.bg }}>
          <h2 className="mb-2 text-lg font-bold" style={{ ...H }}>{p.about.heading}</h2>
          <p className="max-w-2xl text-sm leading-relaxed" style={{ color: soft(d.bg) === "#ffffffcc" ? "#ffffffcc" : "#4b5563" }}>{p.about.body}</p>
        </div>
      )}

      {/* Sık Sorulanlar (akordeon önizlemesi) */}
      {(p.faq ?? []).length > 0 && (
        <div className="px-6 py-8" style={{ order: blkOrder("faq"), display: blkEnabled("faq") ? undefined : "none", background: "#fff" }}>
          <h2 className="mb-3 text-lg font-bold" style={{ ...H }}>{tr ? "Sık Sorulan Sorular" : "FAQ"}</h2>
          <div className="mx-auto max-w-2xl divide-y" style={{ borderColor: "#e5e7eb" }}>
            {(p.faq ?? []).slice(0, 5).map((f, i) => (
              <div key={i} className="py-2.5">
                <div className="flex items-center justify-between gap-2 text-[13px] font-semibold" style={{ color: d.text }}>
                  <span>{f.q}</span><ChevronDown className="size-4 shrink-0" style={{ color: "#9ca3af" }} />
                </div>
                {i === 0 && f.a && <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: "#6b7280" }}>{f.a}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CTA bandı */}
      <div className="px-6 py-10 text-center" style={{ order: blkOrder("cta"), display: blkEnabled("cta") ? undefined : "none", background: d.accent }}>
        <h2 className="text-xl font-bold" style={{ ...H, color: accentTx }}>{p.cta.heading || "Fırsatları Kaçırma"}</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm" style={{ color: soft(d.accent) }}>{p.cta.text}</p>
        <button className="mt-4 rounded-lg px-5 py-2.5 text-sm font-semibold" style={{ background: accentTx === "#ffffff" ? "#fff" : "#111827", color: accentTx === "#ffffff" ? d.accent : "#fff" }}>{p.cta.ctaText || "Keşfet"}</button>
      </div>
      </div>{/* /ana sayfa blokları (flex-col, order'lı) */}

      {/* Footer */}
      <div className="px-6 py-6 text-xs" style={{ background: d.primary, color: soft(d.primary) }}>
        <div className="font-bold" style={{ ...H, color: primaryTx }}>{p.storeName || "Mağazam"}</div>
        <p className="mt-1 max-w-xs">{bp.footer?.about}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          {(bp.footer?.links ?? []).slice(0, 5).map((l, i) => <span key={i}>{l.title}</span>)}
        </div>
        <div className="mt-3 opacity-70">{bp.footer?.copyright}</div>
      </div>
    </div>
  );
}
