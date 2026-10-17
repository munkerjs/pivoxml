"use client";
// Liste "SEO" sütunu: puan küçük bir halka (renk = durum), yanında sade AI ikonu. Hiç AI ile doldurulmamış üründe ikon
// soluk durur, satırın üzerine gelince belirginleşir; tıklayınca içerik + SEO üretilir, kaydedilir, yayındaki sitelere gider.
// AI ile doldurulmuş üründe ikon yerine küçük "AI" işareti (tarih ipucunda).
import * as React from "react";
import { toast } from "sonner";
import { Loader2, Sparkles } from "lucide-react";
import type { MscRow } from "@velocity/db";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { seoAnalyze } from "../feeds/products/MscModal";
import { mscAiFill } from "./actions";

export function SeoCell({ row, onDone }: { row: MscRow; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [doneAt, setDoneAt] = React.useState<Date | null>(null);
  const seo = seoAnalyze(row.metaTitle ?? "", row.metaDescription ?? "", row.metaKeywords ?? [], row.sefUrl ?? "");
  const color = seo.score >= 75 ? "var(--sev-success)" : seo.score >= 50 ? "var(--sev-warning)" : "var(--sev-critical)";
  const filledAt = doneAt ?? (row.aiFilledAt ? new Date(row.aiFilledAt) : null);
  const tip = seo.checks.map((c) => `${c.ok ? "✓" : "✗"} ${c.label}`).join("\n");
  const R = 11, C = 2 * Math.PI * R;

  const run = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!(await confirmDialog({
      title: "AI ile doldurulsun mu?",
      text: `“${row.name}” için açıklamalar, meta başlık/açıklama, anahtar kelimeler ve URL üretilip kaydedilecek; bu alanlar kilitlenir ve ürün yayındaysa sitelere gönderilir.`,
      confirmText: "AI ile doldur",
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
    <div className="flex items-center gap-1.5">
      <span className="relative grid size-7 shrink-0 place-items-center" title={`SEO puanı %${seo.score}\n${tip}`}>
        <svg viewBox="0 0 28 28" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="14" cy="14" r={R} fill="none" stroke="var(--muted)" strokeWidth="3" />
          <circle cx="14" cy="14" r={R} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(seo.score / 100) * C} ${C}`} />
        </svg>
        <span className="text-[9px] leading-none font-bold tabular-nums">{seo.score}</span>
      </span>
      {busy ? (
        <Loader2 className="size-3.5 animate-spin text-[var(--brand)]" aria-label="AI yazıyor" />
      ) : filledAt ? (
        <span className="rounded px-1 text-[9px] font-bold tracking-wide text-[var(--brand-strong)] opacity-70" style={{ background: "var(--brand-soft)" }}
          title={`AI ile dolduruldu · ${filledAt.toLocaleDateString("tr-TR")}`}>AI</span>
      ) : (
        <button type="button" onClick={run} aria-label="AI ile doldur" title="AI ile doldur — açıklama ve SEO alanlarını üret, kaydet, sitelere gönder"
          className={cn("grid size-6 place-items-center rounded-md text-[var(--brand)] opacity-35 transition-opacity hover:bg-[var(--brand-soft)] hover:opacity-100 focus-visible:opacity-100",
            "[tr:hover_&]:opacity-100")}>
          <Sparkles className="size-3.5" />
        </button>
      )}
    </div>
  );
}
