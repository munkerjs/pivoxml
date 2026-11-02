"use client";
import { Badge } from "@/components/ui/badge";

export const SCRAPE_LABEL: Record<string, { label: string; cls: string; hint?: string }> = {
  pending: { label: "Bekliyor", cls: "bg-muted text-muted-foreground" },
  ok: { label: "Toplandı", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  partial: { label: "Kısmi", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400", hint: "Fiyat ya da görsel okunamadı." },
  blocked: { label: "Amazon engelledi", cls: "bg-red-500/10 text-red-700 dark:text-red-400", hint: "Sayfa HTML'ini yükleyerek tamamlayın." },
  error: { label: "Hata", cls: "bg-red-500/10 text-red-700 dark:text-red-400" },
};

export const STATUS_LABEL: Record<string, string> = { draft: "Taslak", ready: "Hazır", archived: "Arşiv" };

export function ScrapeBadge({ status, error }: { status: string; error?: string | null }) {
  const s = SCRAPE_LABEL[status] ?? SCRAPE_LABEL.pending;
  return <Badge variant="secondary" className={s.cls} title={error || s.hint}>{s.label}</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge variant={status === "ready" ? "success" : "outline"}>{STATUS_LABEL[status] ?? status}</Badge>;
}

export function money(v: string | number | null | undefined, cur: string | null | undefined): string {
  const n = typeof v === "string" ? parseFloat(v) : v;
  if (n == null || !Number.isFinite(n)) return "—";
  try { return new Intl.NumberFormat("tr-TR", { style: "currency", currency: cur || "TRY" }).format(n); }
  catch { return `${n.toLocaleString("tr-TR")} ${cur ?? ""}`.trim(); }
}

export function Stars({ value }: { value: string | number | null | undefined }) {
  const n = typeof value === "string" ? parseFloat(value) : value;
  if (n == null || !Number.isFinite(n)) return <span className="text-muted-foreground">—</span>;
  return <span className="whitespace-nowrap tabular-nums"><span className="text-amber-500">★</span> {n.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}</span>;
}

export const textareaCls = "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
