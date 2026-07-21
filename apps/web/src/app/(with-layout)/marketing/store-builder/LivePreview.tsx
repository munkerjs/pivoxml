"use client";
import React from "react";
import { Search, ShoppingCart, Star } from "lucide-react";
import type { StoreBlueprint } from "@/lib/storefront/types";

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
  const { design: d, plan: p } = bp;
  useGoogleFonts(d.headingFont, d.bodyFont);
  const H = { fontFamily: `'${d.headingFont}', sans-serif` };
  const B = { fontFamily: `'${d.bodyFont}', sans-serif` };
  const accentTx = onColor(d.accent);
  const primaryTx = onColor(d.primary);
  const mobile = device === "mobile";

  return (
    <div className="mx-auto overflow-hidden rounded-xl border shadow-sm" style={{ background: d.bg, color: d.text, width: mobile ? 390 : "100%", ...B }}>
      {/* Header */}
      <div className="flex items-center justify-between border-b px-4 py-3" style={{ background: "#fff", borderColor: "#00000010" }}>
        {d.logoUrl ? <img src={d.logoUrl} alt="logo" className="h-6 object-contain" /> : <span className="text-base font-bold" style={{ ...H, color: d.primary }}>{p.storeName || "Mağazam"}</span>}
        {!mobile && (
          <nav className="flex items-center gap-4 text-xs" style={{ color: d.text }}>
            {(bp.header?.menu ?? []).slice(0, 5).map((m, i) => <span key={i}>{m.title}</span>)}
          </nav>
        )}
        <div className="flex items-center gap-3" style={{ color: d.text }}>
          {bp.header?.showSearch !== false && <Search className="size-4" />}
          <ShoppingCart className="size-4" />
        </div>
      </div>

      {/* Hero */}
      <div className="relative px-6 py-12 text-center" style={{ background: p.hero.image ? undefined : d.primary }}>
        {p.hero.image && (
          <>
            <img src={p.hero.image} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${(p.hero.overlay ?? 45) / 100})` }} />
          </>
        )}
        <div className="relative">
          <h1 className="mx-auto max-w-md text-2xl font-bold leading-tight" style={{ ...H, color: p.hero.image ? "#fff" : primaryTx }}>{p.hero.heading || "Kampanya Başlığı"}</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm" style={{ color: p.hero.image ? "#ffffffcc" : soft(d.primary) }}>{p.hero.sub || "Alt başlık metni burada görünür."}</p>
          <button className="mt-5 rounded-lg px-5 py-2.5 text-sm font-semibold" style={{ background: d.accent, color: accentTx }}>{p.hero.ctaText || "Alışverişe Başla"}</button>
        </div>
      </div>

      {/* USP */}
      {p.usps.length > 0 && (
        <div className="grid gap-3 px-6 py-6" style={{ gridTemplateColumns: `repeat(${Math.min(mobile ? 1 : 4, p.usps.length)}, 1fr)`, background: "#fff" }}>
          {p.usps.slice(0, mobile ? 2 : 4).map((u, i) => (
            <div key={i} className="text-center">
              <div className="mx-auto mb-1 flex size-9 items-center justify-center rounded-full" style={{ background: d.accent + "22", color: d.accent }}><Star className="size-4" /></div>
              <div className="text-xs font-semibold" style={{ ...H }}>{u.title}</div>
              <div className="text-[11px]" style={{ color: "#6b7280" }}>{u.text}</div>
            </div>
          ))}
        </div>
      )}

      {/* Ürün ızgarası (placeholder) */}
      <div className="px-6 py-6">
        <h2 className="mb-3 text-lg font-bold" style={{ ...H }}>{p.productBlocks[0]?.heading || "Çok Satanlar"}</h2>
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${mobile ? 2 : 4}, 1fr)` }}>
          {Array.from({ length: mobile ? 2 : 4 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-lg border" style={{ borderColor: "#00000012", background: "#fff" }}>
              <div className="aspect-square" style={{ background: `linear-gradient(135deg, ${d.accent}18, ${d.primary}12)` }} />
              <div className="p-2">
                <div className="h-2 w-3/4 rounded" style={{ background: "#e5e7eb" }} />
                <div className="mt-1.5 text-xs font-bold" style={{ color: d.accent }}>₺{(i + 1) * 149},90</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* CTA bandı */}
      <div className="px-6 py-10 text-center" style={{ background: d.accent }}>
        <h2 className="text-xl font-bold" style={{ ...H, color: accentTx }}>{p.cta.heading || "Fırsatları Kaçırma"}</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm" style={{ color: soft(d.accent) }}>{p.cta.text}</p>
        <button className="mt-4 rounded-lg px-5 py-2.5 text-sm font-semibold" style={{ background: accentTx === "#ffffff" ? "#fff" : "#111827", color: accentTx === "#ffffff" ? d.accent : "#fff" }}>{p.cta.ctaText || "Keşfet"}</button>
      </div>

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
