"use client";
// Rakip Fiyat Takibi ortak parçaları: biçimleyiciler, durum rozetleri, mini grafik, kural cümlesi/eşleşmesi.
import * as React from "react";
import type { RepricingRuleRow } from "@velocity/db";
import { cn } from "@/lib/utils";
import type { CompProduct } from "./actions";

export const tl = (x: number | null | undefined, digits = 2) =>
  x == null ? "—" : "₺" + x.toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const pct = (x: number | null | undefined, digits = 1) =>
  x == null ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : ""}%${Math.abs(x).toLocaleString("tr-TR", { maximumFractionDigits: digits })}`;

export function ago(iso: string | null | undefined): string {
  if (!iso) return "hiç";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "az önce";
  const m = Math.round(s / 60); if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60); if (h < 24) return `${h} sa önce`;
  const d = Math.round(h / 24); return d < 30 ? `${d} gün önce` : new Date(iso).toLocaleDateString("tr-TR");
}
export function until(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "şimdi";
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
  return h > 0 ? `${h} sa ${m % 60} dk` : m > 0 ? `${m} dk` : `${Math.floor(ms / 1000)} sn`;
}
export const CRON_LABEL: Record<string, string> = {
  "0 * * * *": "Saatte bir", "0 */2 * * *": "2 saatte bir", "0 */6 * * *": "6 saatte bir", "0 */12 * * *": "12 saatte bir",
  "0 3 * * *": "Her gün 03:00", "0 3 * * 1": "Her pazartesi 03:00", manual: "Elle",
};
export const cronLabel = (c: string | null | undefined) => (c ? CRON_LABEL[c] ?? c : "Elle");
export const domainOf = (u: string | null | undefined) => { try { return new URL(u ?? "").hostname.replace(/^www\./, ""); } catch { return u ?? ""; } };

export const STATUS: Record<CompProduct["status"], { label: string; tone: "critical" | "success" | "neutral" | "warning" | "notice" }> = {
  expensive: { label: "Pahalıyız", tone: "critical" }, cheaper: { label: "En ucuz biziz", tone: "success" }, equal: { label: "Eşit", tone: "neutral" },
  nodata: { label: "Veri bekleniyor", tone: "notice" }, error: { label: "Okunamadı", tone: "warning" }, external: { label: "Yalnız izleme", tone: "neutral" },
};
const TONE_STYLE: Record<string, React.CSSProperties> = {
  critical: { background: "var(--sev-critical-soft)", color: "var(--sev-critical-fg)" },
  success: { background: "var(--sev-success-soft)", color: "var(--sev-success-fg)" },
  warning: { background: "var(--sev-warning-soft)", color: "var(--sev-warning-fg)" },
  notice: { background: "var(--sev-notice-soft)", color: "var(--sev-notice-fg)" },
  neutral: { background: "var(--muted)", color: "var(--muted-foreground)" },
  brand: { background: "var(--brand-soft)", color: "var(--brand-strong)" },
};
export function Pill({ tone, children, className, title }: { tone: keyof typeof TONE_STYLE | string; children: React.ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn("inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11px] font-semibold whitespace-nowrap", className)} style={TONE_STYLE[tone] ?? TONE_STYLE.neutral}>{children}</span>;
}

/** Mini fiyat grafiği (son gözlemler). Son nokta vurgulu; düşüş yeşil, artış kırmızı. */
export function Sparkline({ values, width = 84, height = 24 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-[11px] text-muted-foreground">{values.length ? "tek ölçüm" : "—"}</span>;
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 4) + 2, height - 3 - ((v - min) / span) * (height - 6)]);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const first = values[0], last = values[values.length - 1];
  const color = last < first ? "var(--sev-success)" : last > first ? "var(--sev-critical)" : "var(--muted-foreground)";
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-label={`Rakip fiyat eğilimi: ${tl(first)} → ${tl(last)}`} role="img">
      <path d={`${d} L${lx.toFixed(1)},${height} L2,${height} Z`} fill={color} opacity={0.08} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={2.4} fill={color} />
    </svg>
  );
}

/** Motorla (lib/scraper/engine.ts ruleMatches) aynı kapsam eşleşmesi. close_on_removal fiyat kuralı değildir. */
export function ruleFor(rules: RepricingRuleRow[], p: Pick<CompProduct, "mscId" | "brand" | "category">, priceOnly = true): RepricingRuleRow | null {
  if (!p.mscId) return null;
  return rules.find((r) => r.isActive && (!priceOnly || r.effectType !== "close_on_removal") && (
    r.scope === "all" || (r.scope === "product" && r.scopeValue === p.mscId)
    || (r.scope === "brand" && (p.brand ?? "").toLocaleLowerCase("tr") === (r.scopeValue ?? "").toLocaleLowerCase("tr"))
    || (r.scope === "category" && (p.category ?? "").toLocaleLowerCase("tr").includes((r.scopeValue ?? "").toLocaleLowerCase("tr")))
  )) ?? null;
}

export function scopeText(r: Pick<RepricingRuleRow, "scope" | "scopeValue">, productName?: string): string {
  if (r.scope === "all") return "Tüm takip edilen ürünlerde";
  if (r.scope === "product") return productName ? `“${productName}” ürününde` : "Tek üründe";
  return r.scope === "brand" ? `${r.scopeValue} markasında` : `“${r.scopeValue}” kategorisinde`;
}
export function effectText(type: string, value: string | number): string {
  const v = Number(value) || 0;
  const n = v.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  switch (type) {
    case "percent_below": return `en ucuz rakibin %${n} altına in`;
    case "fixed_below": return `en ucuz rakibin ₺${n} altına in`;
    case "percent_above": return `en ucuz rakibin %${n} üstünde dur`;
    case "fixed_above": return `en ucuz rakibin ₺${n} üstünde dur`;
    default: return "rakip ürünü kaldırırsa ürünü satışa kapat";
  }
}
