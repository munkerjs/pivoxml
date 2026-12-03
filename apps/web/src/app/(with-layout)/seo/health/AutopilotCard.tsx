"use client";
// SEO Otopilot kartı (Site Sağlığı): site başına aç/kapa, günlük ürün sayısı, aylık bütçe, deneme onayı, son planlar.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Bot, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AUTOPILOT_DAILY_MAX, AUTOPILOT_DAILY_MIN, AUTOPILOT_TRIAL_SIZE, isPlanOpen } from "@/lib/seoAutopilot/core";
import { autopilotRunNowAction, autopilotSaveAction, autopilotTrialAction, autopilotViewAction, type AutopilotView } from "./actions";

const nf = new Intl.NumberFormat("tr-TR");
const usd = (n: number) => `$${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const STATUS: Record<string, string> = {
  draft: "Taslak", running: "Sürüyor", paused: "Duraklatıldı", budget_paused: "Bütçe nedeniyle durdu", cancelled: "İptal", completed: "Tamamlandı",
};

export function AutopilotCard({ channelId }: { channelId: string }) {
  const [v, setV] = React.useState<AutopilotView | null>(null);
  const [form, setForm] = React.useState({ enabled: false, dailyLimit: 300, monthlyBudgetUsd: 20 });
  const [busy, setBusy] = React.useState("");

  const load = React.useCallback(async () => {
    try {
      const r = await autopilotViewAction(channelId);
      if (!r.ok) { toast.error(r.error); return; }
      setV(r.data);
      if (r.data.rec) setForm({ enabled: r.data.rec.enabled, dailyLimit: r.data.rec.dailyLimit, monthlyBudgetUsd: r.data.rec.monthlyBudgetUsd });
    } catch { /* geçici */ }
  }, [channelId]);
  React.useEffect(() => { setV(null); void load(); }, [load]);
  // Açık plan varken 30 sn'de bir ilerlemeyi tazele.
  const open = !!v?.plans.some((p) => isPlanOpen(p.status));
  React.useEffect(() => {
    if (!open) return;
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [open, load]);

  const act = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => {
    setBusy(key);
    try {
      const r = await fn();
      if (!r.ok) toast.error(r.error ?? "İşlem başarısız."); else { toast.success(ok); await load(); }
    } catch (e) { toast.error((e as Error).message || "İşlem başarısız."); }
    finally { setBusy(""); }
  };
  const save = (enabled: boolean) => act("save", () => autopilotSaveAction(channelId, { ...form, enabled }),
    enabled ? "Otopilot açık. İlk 20 ürünlük deneme 10 dakika içinde başlar." : "Ayarlar kaydedildi.");
  const runNow = async () => {
    setBusy("run");
    try {
      const r = await autopilotRunNowAction(channelId);
      if (!r.ok) toast.error(r.error); else { toast.message(r.data.note); await load(); }
    } catch (e) { toast.error((e as Error).message || "Başlatılamadı."); }
    finally { setBusy(""); }
  };

  if (!v) return <div className="rounded-xl border p-4 text-sm text-muted-foreground"><Loader2 className="mr-1 inline size-4 animate-spin" /> SEO Otopilot yükleniyor…</div>;
  const rec = v.rec;
  const trial = rec?.trialPlanId ? v.plans.find((p) => p.id === rec.trialPlanId) : undefined;
  const waitingTrial = !!rec?.enabled && !!trial && !rec.trialApproved && !isPlanOpen(trial.status);
  const backlogTotal = v.backlog.reduce((a, b) => a + b.count, 0);
  const days = form.dailyLimit > 0 ? Math.ceil(backlogTotal / form.dailyLimit) : 0;

  return (
    <div className="rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Bot className="mt-0.5 size-5 shrink-0" />
          <div>
            <div className="font-medium">SEO Otopilot {rec?.enabled ? <span className="ml-1 rounded bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700">Açık</span> : <span className="ml-1 rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">Kapalı</span>}</div>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Her gün en acil ürünleri kendisi seçer, Toplu SEO Editörü kurallarıyla açıklama ve meta yazar, siteye gönderir.
              Sıra: Google&apos;ın taradığı ama almadığı ürünler → açıklaması olmayanlar → kısa açıklamalılar → meta açıklaması boşlar.
              Son 90 günde işlenen ürüne yeniden dokunmaz. İlk {AUTOPILOT_TRIAL_SIZE} ürün deneme olarak işlenir; siz onaylayınca günlük çalışma başlar.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="block text-xs text-muted-foreground">Günde kaç ürün ({AUTOPILOT_DAILY_MIN}–{AUTOPILOT_DAILY_MAX})</span>
              <input type="number" min={AUTOPILOT_DAILY_MIN} max={AUTOPILOT_DAILY_MAX} className="mt-1 w-32 rounded-md border bg-background px-3 py-2 text-sm"
                value={form.dailyLimit} onChange={(e) => setForm((f) => ({ ...f, dailyLimit: Number(e.target.value) }))} />
            </label>
            <label className="text-sm">
              <span className="block text-xs text-muted-foreground">Aylık bütçe tavanı (USD)</span>
              <input type="number" min={0} step="1" className="mt-1 w-32 rounded-md border bg-background px-3 py-2 text-sm"
                value={form.monthlyBudgetUsd} onChange={(e) => setForm((f) => ({ ...f, monthlyBudgetUsd: Number(e.target.value) }))} />
            </label>
            {rec?.enabled
              ? <>
                  <Button variant="outline" onClick={() => save(true)} disabled={!!busy}>{busy === "save" && <Loader2 className="size-4 animate-spin" />}Kaydet</Button>
                  <Button variant="outline" onClick={() => save(false)} disabled={!!busy}>Kapat</Button>
                </>
              : <Button onClick={() => save(true)} disabled={!!busy || !!v.modelError}>{busy === "save" && <Loader2 className="size-4 animate-spin" />}Otopilotu aç</Button>}
          </div>
          <p className="text-xs text-muted-foreground">
            Model: {v.model ? `${v.model.label}${v.model.free ? " (ücretsiz rota — bütçe harcamaz)" : ""}` : <span className="text-destructive">{v.modelError}</span>}
            {" · "}Bu ay harcanan: {usd(v.monthSpentUsd)} / {usd(form.monthlyBudgetUsd)}
          </p>
          {rec?.enabled && (rec.lastNote || rec.lastError) && (
            <p className={`rounded-md border p-2 text-sm ${rec.lastError ? "border-destructive/40 text-destructive" : ""}`}>
              {rec.lastError ? `Son hata: ${rec.lastError}` : rec.lastNote}
            </p>
          )}
          {waitingTrial && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
              <b>Deneme bitti.</b> {nf.format(trial!.completed)} ürün işlendi{trial!.failed ? `, ${nf.format(trial!.failed)} hata` : ""}.
              Sonuçları <Link className="underline" href="/marketing/seo-editor">Toplu SEO Editörü</Link>&apos;nde ya da sitede birkaç ürüne bakarak inceleyin.
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => act("approve", () => autopilotTrialAction(channelId, "approve"), `Onaylandı. Her gün ${form.dailyLimit} ürün işlenecek.`)} disabled={!!busy}>
                  Beğendim, her gün devam et
                </Button>
                <Button size="sm" variant="outline" onClick={() => act("reset", () => autopilotTrialAction(channelId, "reset"), "Yeni deneme sonraki turda başlar.")} disabled={!!busy}>
                  Yeni 20 ürünle tekrar dene
                </Button>
              </div>
            </div>
          )}
          {rec?.enabled && !waitingTrial && (
            <Button size="sm" variant="ghost" onClick={runNow} disabled={!!busy}>{busy === "run" && <Loader2 className="size-4 animate-spin" />}Bugünkü adımı şimdi çalıştır</Button>
          )}
        </div>

        <div className="space-y-2 text-sm">
          <div className="text-xs text-muted-foreground">Sırada bekleyen ürünler: <b className="text-foreground">{nf.format(backlogTotal)}</b>{days > 0 ? ` · bu hızla yaklaşık ${nf.format(days)} gün` : ""}</div>
          <ul className="space-y-0.5">
            {v.backlog.map((b) => <li key={b.label} className="flex justify-between gap-2"><span className="text-muted-foreground">{b.label}</span><span className="tabular-nums">{nf.format(b.count)}</span></li>)}
          </ul>
          {!!v.plans.length && (
            <details className="text-xs" open={open}>
              <summary className="cursor-pointer text-muted-foreground">Otopilotun planları</summary>
              <ul className="mt-1 space-y-0.5">
                {v.plans.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span className="truncate">{p.name.replace(/^SEO Otopilot · [^·]+ · /, "")}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{nf.format(p.completed)}/{nf.format(p.total)} · {STATUS[p.status] ?? p.status} · {usd(p.costUsd)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
