"use client";
// Günlük Görevler görünümü: bugünün özeti (tamamlanan görev, seri), hedefli görev kartları, son 14 gün, sistemi iyileştiren fırsatlar.
import React from "react";
import Link from "next/link";
import { ArrowRight, Bell, Boxes, CheckCircle2, CircleDashed, Coins, Flame, PackageX, Radar, Search, Target, TrendingUp } from "lucide-react";
import type { DailyTask } from "@/lib/dailyTasks/tasks";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface Opportunity { tone: "good" | "warn" | "info"; icon: "coins" | "stock" | "radar" | "trend" | "search" | "bell" | "box"; title: string; sub: string; href: string; cta: string }

const ICONS = { coins: Coins, stock: PackageX, radar: Radar, trend: TrendingUp, search: Search, bell: Bell, box: Boxes };
const TONE = {
  good: "bg-[color-mix(in_srgb,var(--sev-success)_12%,transparent)] text-[var(--sev-success)]",
  warn: "bg-[color-mix(in_srgb,var(--sev-warning)_14%,transparent)] text-[var(--sev-warning-fg)]",
  info: "bg-[color-mix(in_srgb,var(--sev-notice)_12%,transparent)] text-[var(--sev-notice)]",
};
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("tr-TR", { day: "2-digit", month: "short" });

export function TasksView({ tasks, streak, history, opportunities }: {
  tasks: DailyTask[]; streak: number; history: { day: string; competition: number; suggestions: number }[]; opportunities: Opportunity[];
}) {
  const active = tasks.filter((t) => t.status !== "empty");
  const done = active.filter((t) => t.status === "done").length;
  const todayTotal = tasks.reduce((s, t) => s + t.doneToday, 0);
  const allDone = active.length > 0 && done === active.length;
  const keys = tasks.map((t) => t.key);
  const max = Math.max(1, ...history.map((h) => keys.reduce((s, k) => s + (k === "competition" ? h.competition : h.suggestions), 0)));

  return (
    <div className="space-y-4">
      {/* Bugünün özeti */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={cn("flex items-center gap-3 rounded-xl border bg-card p-4", allDone && "border-[color-mix(in_srgb,var(--sev-success)_45%,var(--border))]")}>
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", allDone ? TONE.good : TONE.info)}>{allDone ? <CheckCircle2 className="size-6" /> : <Target className="size-6" />}</span>
          <div>
            <div className="text-xs font-medium text-muted-foreground">Bugünkü görevler</div>
            <div className="text-2xl font-bold tabular-nums">{done}<span className="text-base font-medium text-muted-foreground"> / {active.length || tasks.length}</span></div>
            <div className="text-[11px] text-muted-foreground">{allDone ? "Hepsi tamam — harika iş!" : active.length ? "Hedefe kalanları aşağıdan tamamla" : "Bugün bekleyen iş yok"}</div>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", streak ? TONE.warn : "bg-muted text-muted-foreground")}><Flame className="size-6" /></span>
          <div>
            <div className="text-xs font-medium text-muted-foreground">Seri</div>
            <div className="text-2xl font-bold tabular-nums">{streak}<span className="text-base font-medium text-muted-foreground"> gün</span></div>
            <div className="text-[11px] text-muted-foreground">Tüm görevlerin tamamlandığı ardışık günler</div>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
          <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", TONE.info)}><CheckCircle2 className="size-6" /></span>
          <div>
            <div className="text-xs font-medium text-muted-foreground">Bugün verdiğin karar</div>
            <div className="text-2xl font-bold tabular-nums">{todayTotal.toLocaleString("tr-TR")}</div>
            <div className="text-[11px] text-muted-foreground">Onay, red, takibe alma — sistemi her gün biraz daha doğru yapar</div>
          </div>
        </div>
      </div>

      {/* Görevler */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Bugünün görevleri</h2>
        {tasks.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Paketinde görev üreten modül yok.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {tasks.map((t) => {
            const pct = Math.min(100, Math.round((t.doneToday / Math.max(1, t.target)) * 100));
            return (
              <div key={t.key} className={cn("flex flex-col rounded-xl border bg-card p-4", t.status === "done" && "border-[color-mix(in_srgb,var(--sev-success)_45%,var(--border))]")}>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold leading-snug">{t.title}</h3>
                  {t.status === "done" ? <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", TONE.good)}><CheckCircle2 className="size-3.5" /> Tamam</span>
                    : t.status === "empty" ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Bekleyen iş yok</span>
                    : <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", TONE.info)}><CircleDashed className="size-3.5" /> {t.target - t.doneToday} kaldı</span>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{t.description}</p>
                <div className="mt-3">
                  <div className="flex items-baseline justify-between text-xs"><span className="font-medium tabular-nums">{t.doneToday} / {t.target}</span><span className="text-muted-foreground tabular-nums">{t.pending.toLocaleString("tr-TR")} bekliyor</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: t.status === "done" ? "var(--sev-success)" : "var(--sev-notice)" }} /></div>
                </div>
                <div className="mt-3 flex justify-end">
                  <Button asChild size="sm" variant={t.status === "todo" ? "default" : "outline"} disabled={t.pending === 0}><Link href={t.href}>{t.cta} <ArrowRight className="size-4" /></Link></Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Son 14 gün */}
      {tasks.length > 0 && (
        <section className="rounded-xl border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Son 14 gün</h2>
            <div className="flex gap-3 text-[11px] text-muted-foreground">
              {keys.includes("competition") && <span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-[var(--sev-notice)]" /> Rekabet Analizi</span>}
              {keys.includes("suggestions") && <span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-[var(--progress)]" /> Rakip önerileri</span>}
            </div>
          </div>
          <div className="flex h-28 items-end gap-1.5">
            {history.map((h) => {
              const c = keys.includes("competition") ? h.competition : 0, s = keys.includes("suggestions") ? h.suggestions : 0;
              return (
                <div key={h.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${dayLabel(h.day)}: ${c} rekabet kararı, ${s} öneri kararı`}>
                  <div className="flex w-full max-w-7 flex-col justify-end overflow-hidden rounded-sm" style={{ height: `${((c + s) / max) * 100}%`, minHeight: c + s ? 3 : 0 }}>
                    <div style={{ height: `${(s / Math.max(1, c + s)) * 100}%` }} className="bg-[var(--progress)]" />
                    <div style={{ height: `${(c / Math.max(1, c + s)) * 100}%` }} className="bg-[var(--sev-notice)]" />
                  </div>
                  <span className="text-[10px] text-muted-foreground tabular-nums">{dayLabel(h.day).split(" ")[0]}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Fırsatlar */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Sistemi iyileştirecek fırsatlar</h2>
        {opportunities.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Şu an öne çıkan bir fırsat yok.</p> : (
          <div className="divide-y rounded-xl border bg-card">
            {opportunities.map((o, i) => {
              const Icon = ICONS[o.icon];
              return (
                <div key={i} className="flex flex-wrap items-center gap-3 p-3">
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", TONE[o.tone])}><Icon className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{o.title}</div>
                    <div className="text-xs text-muted-foreground">{o.sub}</div>
                  </div>
                  <Button asChild size="sm" variant="outline"><Link href={o.href}>{o.cta} <ArrowRight className="size-4" /></Link></Button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
