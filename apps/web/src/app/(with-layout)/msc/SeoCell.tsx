"use client";
// Liste "SEO" sütunu: ürün detayındaki puanla aynı hesap (%), altında — ürün hiç AI ile doldurulmadıysa — tek tıkla
// "AI ile doldur": açıklama + SEO alanları üretilir, karta kaydedilir (alanlar kilitlenir) ve yayındaki sitelere gönderilir.
import * as React from "react";
import { toast } from "sonner";
import { Loader2, Sparkles } from "lucide-react";
import type { MscRow } from "@velocity/db";
import { confirmDialog } from "@/lib/confirm";
import { seoAnalyze } from "../feeds/products/MscModal";
import { mscAiFill } from "./actions";

export function SeoCell({ row, onDone }: { row: MscRow; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [doneAt, setDoneAt] = React.useState<Date | null>(null);
  const seo = seoAnalyze(row.metaTitle ?? "", row.metaDescription ?? "", row.metaKeywords ?? [], row.sefUrl ?? "");
  const color = seo.score >= 75 ? "var(--sev-success)" : seo.score >= 50 ? "var(--sev-warning)" : "var(--sev-critical)";
  const filled = !!(row.aiFilledAt || doneAt);
  const run = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!(await confirmDialog({
      title: "AI ile doldurulsun mu?",
      text: `“${row.name}” için kısa/uzun açıklama, meta başlık, meta açıklama, anahtar kelimeler ve URL üretilip karta kaydedilecek; bu alanlar kilitlenir ve ürün yayındaysa sitelere hemen gönderilir.`,
      confirmText: "Evet, AI ile doldur",
    }))) return;
    setBusy(true);
    try {
      const r = await mscAiFill(row.id, false, { persist: true });
      if (r.ok) { setDoneAt(new Date()); toast.success(`AI içerik kaydedildi${r.synced ? ` · ${r.synced} sitede güncellendi` : ""}.`); onDone(); }
      else toast.error(r.error ?? "AI içerik üretilemedi.");
    } catch (err) { toast.error("AI içerik üretilemedi: " + (err as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex flex-col items-start gap-1" title={seo.checks.map((c) => `${c.ok ? "✓" : "○"} ${c.label}`).join("\n")}>
      <span className="inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-semibold tabular-nums text-white" style={{ background: color, color: seo.score >= 50 && seo.score < 75 ? "#1c1917" : "#fff" }}>%{seo.score}</span>
      {!filled && (
        <button type="button" onClick={run} disabled={busy}
          className="inline-flex h-5 items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--brand)_40%,var(--border))] bg-[var(--brand-soft)] px-1.5 text-[10px] font-semibold whitespace-nowrap text-[var(--brand-strong)] hover:opacity-80 disabled:opacity-60">
          {busy ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}{busy ? "Yazıyor…" : "AI ile doldur"}
        </button>
      )}
    </div>
  );
}
