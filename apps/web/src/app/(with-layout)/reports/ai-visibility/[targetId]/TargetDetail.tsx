"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Play, Sparkles, Trash2, Plus, ExternalLink, AlertTriangle, Wand2 } from "lucide-react";
import { explainRunError } from "@/lib/aiVisibility/explain";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import type { TargetDetailData } from "../actions";
import { runNow, suggestPrompts, addPrompts, removePrompt, editPrompt, updateTarget, autoPromptsNow } from "../actions";

const pct = (n: number | null | undefined) => (n != null ? `%${Number(n).toFixed(0)}` : "—");

/** Basit haftalık trend çizgi grafiği (tema-uyumlu SVG). */
function TrendChart({ data }: { data: { week: string; presence: number; citation: number }[] }) {
  if (data.length < 2) return <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">Trend için en az 2 haftalık ölçüm gerekir.</div>;
  const w = 720, h = 180, pad = 30;
  const xs = data.map((_, i) => pad + (i / (data.length - 1)) * (w - 2 * pad));
  const sy = (v: number) => (h - pad) - (v / 100) * (h - 2 * pad);
  const line = (key: "presence" | "citation") => data.map((d, i) => `${xs[i]},${sy(d[key])}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full">
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} className="stroke-border" />
      {[0, 50, 100].map((g) => <text key={g} x={pad - 6} y={sy(g) + 3} textAnchor="end" className="fill-muted-foreground text-[10px]">%{g}</text>)}
      <polyline points={line("presence")} fill="none" style={{ stroke: "var(--chart-2)" }} strokeWidth={2.5} />
      <polyline points={line("citation")} fill="none" style={{ stroke: "var(--chart-1)" }} strokeWidth={2.5} />
      {data.map((d, i) => <text key={i} x={xs[i]} y={h - pad + 14} textAnchor="middle" className="fill-muted-foreground text-[10px]">{new Date(d.week + "T00:00:00").toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit" })}</text>)}
    </svg>
  );
}

export function TargetDetail({ data, setup }: { data: TargetDetailData; setup: { hasEngineKey: boolean; engines: string[] } }) {
  const router = useRouter();
  const { target, prompts, latest, trend } = data;
  const lastAttempt = data.runs[0] ?? null;
  const [autoBusy, setAutoBusy] = React.useState(false);
  const doAuto = async () => {
    setAutoBusy(true);
    try {
      const r = await autoPromptsNow(target.id);
      if (r.ok) { toast.success(`${r.added ?? 0} soru hazırlandı. Şimdi "Şimdi Çalıştır" ile ölçebilirsiniz.`); router.refresh(); }
      else toast.error(r.error ?? "Sorular hazırlanamadı.");
    } catch { toast.error("Sorular hazırlanamadı. Tekrar deneyin."); }
    finally { setAutoBusy(false); }
  };
  const [running, setRunning] = React.useState(false);
  const [detail, setDetail] = React.useState<{ prompt: string; results: TargetDetailData["latest"]["results"] } | null>(null);

  // Prompt yönetimi
  const [addOpen, setAddOpen] = React.useState(false);
  const [category, setCategory] = React.useState("");
  const [suggesting, setSuggesting] = React.useState(false);
  const [drafts, setDrafts] = React.useState<string[]>([]);
  const [manual, setManual] = React.useState("");

  // Ayarlar
  const [aliases, setAliases] = React.useState(target.brandAliases.join(", "));
  const [weekly, setWeekly] = React.useState(target.weekly);
  const [enabled, setEnabled] = React.useState(target.enabled);

  const resultsByPrompt = React.useMemo(() => {
    const m = new Map<string, TargetDetailData["latest"]["results"]>();
    for (const r of latest.results) { if (!r.promptId) continue; const a = m.get(r.promptId) ?? []; a.push(r); m.set(r.promptId, a); }
    return m;
  }, [latest.results]);

  const doRun = async () => {
    if (!setup.hasEngineKey) { toast.error("Önce Araçlar → Entegrasyonlar'dan Gemini veya Perplexity anahtarı ekleyin."); return; }
    setRunning(true);
    try {
      const r = await runNow(target.id);
      if (r.ok) toast.success(`Ölçüm başladı (${prompts.filter((p) => p.enabled).length || 10} soru × ${setup.engines.join(" + ")}). Birkaç dakika sonra sayfayı yenileyin.`); else toast.error(r.error ?? "Başlatılamadı");
    } catch { toast.error("Başlatılamadı. Tekrar deneyin."); }
    finally { setRunning(false); }
  };

  const doSuggest = async () => {
    if (!category.trim()) { toast.error("Bir kategori girin (ör. kırtasiye)."); return; }
    setSuggesting(true);
    const r = await suggestPrompts(target.id, category.trim());
    setSuggesting(false);
    if (r.ok && r.prompts) setDrafts(r.prompts); else toast.error(r.error ?? "Üretilemedi");
  };

  const saveDrafts = async () => {
    const texts = [...drafts, ...manual.split("\n").map((s) => s.trim()).filter(Boolean)];
    if (texts.length === 0) { toast.error("Eklenecek soru yok."); return; }
    const r = await addPrompts(target.id, texts);
    if (r.ok) { toast.success(`${texts.length} soru eklendi`); setAddOpen(false); setDrafts([]); setManual(""); setCategory(""); router.refresh(); }
    else toast.error(r.error ?? "Eklenemedi");
  };

  const togglePrompt = async (id: string, en: boolean) => { const r = await editPrompt(id, { enabled: en }); if (r.ok) router.refresh(); else toast.error(r.error ?? "Güncellenemedi"); };
  const delPrompt = async (id: string) => { if (!confirm("Bu soru silinsin mi?")) return; const r = await removePrompt(id); if (r.ok) { toast.success("Silindi"); router.refresh(); } else toast.error(r.error ?? "Silinemedi"); };

  const saveSettings = async () => {
    const r = await updateTarget(target.id, { brandAliases: aliases.split(",").map((s) => s.trim()).filter(Boolean), weekly, enabled });
    if (r.ok) { toast.success("Ayarlar kaydedildi"); router.refresh(); } else toast.error(r.error ?? "Kaydedilemedi");
  };

  const per = latest.run?.perEngine ?? {};

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{target.domain} · {latest.run ? `Son ölçüm: ${new Date(latest.run.startedAt).toLocaleString("tr-TR")}` : "Henüz ölçüm yok"}</p>
        <Button onClick={doRun} disabled={running}><Play className="size-4" /> {running ? "Başlatılıyor…" : "Şimdi Çalıştır"}</Button>
      </div>

      {!setup.hasEngineKey && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>Ölçüm için <strong>Gemini</strong> ya da <strong>Perplexity</strong> API anahtarı gerekli. <Link href="/tools/ai" className="underline">Araçlar → Entegrasyonlar</Link>&apos;dan ekleyin.</span>
        </div>
      )}
      {setup.hasEngineKey && lastAttempt?.status === "error" && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span><strong>Son ölçüm ({new Date(lastAttempt.startedAt).toLocaleDateString("tr-TR")}) tamamlanamadı: {explainRunError(lastAttempt.errorMessage).title}.</strong> {explainRunError(lastAttempt.errorMessage).fix}</span>
        </div>
      )}
      {setup.hasEngineKey && <p className="text-xs text-muted-foreground">Ölçümde kullanılan yapay zekâ: {setup.engines.join(", ")}.</p>}

      {/* KPI */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="pb-1"><CardTitle className="text-sm font-medium text-muted-foreground">Görünürlük Oranı</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold text-emerald-600">{pct(latest.run?.presenceRate ? Number(latest.run.presenceRate) : null)}</div><p className="text-xs text-muted-foreground">markanın anıldığı sorular</p></CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-sm font-medium text-muted-foreground">Citation Oranı</CardTitle></CardHeader><CardContent><div className="text-2xl font-bold">{pct(latest.run?.citationRate ? Number(latest.run.citationRate) : null)}</div><p className="text-xs text-muted-foreground">domainin kaynak verildiği sorular</p></CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-sm font-medium text-muted-foreground">Motor Kırılımı</CardTitle></CardHeader><CardContent className="space-y-1 pt-1 text-sm">
          {Object.keys(per).length === 0 ? <span className="text-muted-foreground">—</span> : Object.entries(per).map(([e, v]) => <div key={e} className="flex justify-between"><span className="capitalize text-muted-foreground">{e}</span><span className="tabular-nums">%{v.presence.toFixed(0)} · %{v.citation.toFixed(0)}</span></div>)}
        </CardContent></Card>
      </div>

      {/* Trend */}
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Haftalık Trend <span className="text-xs font-normal text-muted-foreground">(<span style={{ color: "var(--chart-2)" }}>görünürlük</span> · <span style={{ color: "var(--chart-1)" }}>citation</span>)</span></CardTitle></CardHeader><CardContent><TrendChart data={trend} /></CardContent></Card>

      {/* Prompt tablosu */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-base">Sorular ({prompts.length})</CardTitle>
          <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}><Plus className="size-4" /> Soru Ekle</Button>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {prompts.length === 0 ? (
            <div className="space-y-3 py-8 text-center text-sm text-muted-foreground">
              <p>Henüz soru yok — ölçüm yapılamaz. Sitenizdeki ürün kategorilerine göre 10 soruyu otomatik hazırlayabilir ya da &quot;Soru Ekle&quot; ile kendiniz yazabilirsiniz.</p>
              <Button size="sm" onClick={doAuto} disabled={autoBusy}><Wand2 className="size-4" /> {autoBusy ? "Hazırlanıyor…" : "10 soruyu otomatik hazırla"}</Button>
            </div>
          ) : prompts.map((p) => {
            const rs = resultsByPrompt.get(p.id) ?? [];
            return (
              <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <Switch checked={p.enabled} onCheckedChange={(v) => togglePrompt(p.id, v)} />
                <button className="min-w-0 flex-1 text-left text-sm hover:underline disabled:cursor-default disabled:no-underline" disabled={rs.length === 0} onClick={() => setDetail({ prompt: p.text, results: rs })}>{p.text}</button>
                <div className="flex shrink-0 gap-1">
                  {rs.map((r) => <Badge key={r.id} variant={r.mentioned ? "success" : "secondary"} title={`${r.engine}: ${r.mentioned ? "anıldı" : "anılmadı"}${r.cited ? " · kaynak" : ""}`}>{r.engine[0].toUpperCase()}{r.cited ? "★" : ""}</Badge>)}
                </div>
                {rs.length > 0 && rs.every((r) => !r.mentioned) && (
                  <Button variant="outline" size="sm" className="h-8 shrink-0" title="Yapay zekâ bu soruda sitenizi anmadı. Bu soruyu yanıtlayan bir blog yazısı, sitenizin kaynak gösterilme şansını artırır."
                    onClick={() => {
                      try { sessionStorage.setItem("blog-compose:prefill", JSON.stringify({ channelId: data.target.channelId, topic: p.text, questions: [p.text] })); } catch { /* yok */ }
                      router.push(`/channels/${data.target.channelId}/blog/compose`);
                    }}>
                    <Sparkles className="size-3.5" /> Blog yaz
                  </Button>
                )}
                <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-destructive" onClick={() => delPrompt(p.id)}><Trash2 className="size-4" /></Button>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Ayarlar */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Ayarlar</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5"><Label>Marka Adları (virgülle)</Label><Input value={aliases} onChange={(e) => setAliases(e.target.value)} /></div>
          <div className="flex items-center justify-between"><div><p className="text-sm font-medium">Haftalık otomatik ölçüm</p><p className="text-xs text-muted-foreground">Her hafta otomatik çalışır.</p></div><Switch checked={weekly} onCheckedChange={setWeekly} /></div>
          <div className="flex items-center justify-between"><div><p className="text-sm font-medium">Aktif</p><p className="text-xs text-muted-foreground">Kapalıysa otomatik ölçülmez.</p></div><Switch checked={enabled} onCheckedChange={setEnabled} /></div>
          <div className="border-t pt-4"><Button onClick={saveSettings}>Ayarları Kaydet</Button></div>
        </CardContent>
      </Card>

      {/* Soru ekle modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Soru Ekle" className="max-w-lg">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>AI ile Öner</Label>
            <div className="flex gap-2"><Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Kategori (ör. kırtasiye, oyuncak)" /><Button type="button" variant="outline" onClick={doSuggest} disabled={suggesting}><Sparkles className="size-4" /> {suggesting ? "Üretiliyor…" : "Öner"}</Button></div>
          </div>
          {drafts.length > 0 && <div className="max-h-48 space-y-1 overflow-auto rounded-md border p-2">
            {drafts.map((d, i) => <label key={i} className="flex items-start gap-2 text-sm"><input type="checkbox" defaultChecked className="mt-1" onChange={(e) => { if (!e.target.checked) setDrafts((p) => p.filter((_, j) => j !== i)); }} /><span>{d}</span></label>)}
          </div>}
          <div className="space-y-1.5"><Label>Elle Ekle (her satır bir soru)</Label><textarea className="min-h-20 w-full rounded-md border border-input bg-transparent p-2 text-sm" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Bir soru yazın…" /></div>
          <div className="flex justify-end gap-2 border-t pt-4"><Button variant="outline" onClick={() => setAddOpen(false)}>Vazgeç</Button><Button onClick={saveDrafts}>Ekle</Button></div>
        </div>
      </Modal>

      {/* Sonuç detay modal */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Cevap Detayı" className="max-w-2xl">
        {detail && <div className="space-y-4">
          <p className="text-sm font-medium">{detail.prompt}</p>
          {detail.results.map((r) => (
            <div key={r.id} className="rounded-md border p-3">
              <div className="mb-1 flex items-center gap-2 text-sm"><Badge variant="secondary" className="capitalize">{r.engine}</Badge>{r.mentioned && <Badge variant="success">anıldı</Badge>}{r.cited && <Badge>kaynak verildi</Badge>}</div>
              <p className="whitespace-pre-wrap text-xs text-muted-foreground">{r.excerpt || "—"}</p>
              {r.citations.length > 0 && <div className="mt-2 space-y-0.5">{r.citations.map((u, i) => <a key={i} href={u} target="_blank" rel="noopener" className="flex items-center gap-1 text-xs text-primary hover:underline"><ExternalLink className="size-3" />{u}</a>)}</div>}
            </div>
          ))}
        </div>}
      </Modal>
    </div>
  );
}
