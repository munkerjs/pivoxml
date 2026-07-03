"use client";
import React from "react";
import { toast } from "sonner";
import { Sparkles, Loader2, RefreshCw, TrendingUp, Megaphone, ListTree, Search, Bot, PenLine, CalendarDays, Package, LineChart, Tag, ArrowUpRight, ArrowDownRight, ArrowRight, Download, FileText, FileSpreadsheet, Printer, Mail } from "lucide-react";
import type { AnalysisRow, AnalysisResult } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { Switch } from "@/components/ui/switch";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { getProductAnalysis, runProductAnalysisAction, type AnalysisTarget } from "@/app/(with-layout)/msc/analysisActions";
import { listLinkableProducts, type AiFillOptions } from "@/app/(with-layout)/msc/actions";
import { exportAnalysis } from "./analysisExport";

/** Bölüm başlığı + ikon. wide → lg'de tam satır kaplar. */
function Section({ icon: Icon, title, children, wide }: { icon: React.ElementType; title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`rounded-lg border p-4 ${wide ? "lg:col-span-2" : ""}`}>
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Icon className="size-4 text-primary" /> {title}</p>
      {children}
    </div>
  );
}
const Bullets = ({ items }: { items: string[] }) =>
  items.length ? <ul className="space-y-1 text-sm text-muted-foreground">{items.map((x, i) => <li key={i} className="flex gap-2"><span className="text-primary">•</span><span>{x}</span></li>)}</ul>
    : <p className="text-sm text-muted-foreground">—</p>;
const Chips = ({ items }: { items: string[] }) =>
  items.length ? <div className="flex flex-wrap gap-1.5">{items.map((x, i) => <span key={i} className="rounded-md border bg-muted/40 px-2 py-0.5 text-xs">{x}</span>)}</div>
    : <p className="text-sm text-muted-foreground">—</p>;

// --- Görsel yardımcılar: 12 aylık şerit + satış tahmini timeline ---
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const MONTHS_ABBR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const lc = (s: string) => s.toLocaleLowerCase("tr");

/** AI'nın döndürdüğü ay adlarını 12 aylık ısı-şeridinde işaretler. */
function MonthStrip({ items, tone }: { items: string[]; tone: "emerald" | "violet" }) {
  const joined = items.map(lc);
  const on = tone === "emerald" ? "border-emerald-500 bg-emerald-500 text-white" : "border-violet-500 bg-violet-500 text-white";
  if (!items.length) return <p className="text-sm text-muted-foreground">—</p>;
  return (
    <div className="grid grid-cols-6 gap-1 sm:grid-cols-12">
      {MONTHS_ABBR.map((m, i) => {
        const active = joined.some((it) => it.includes(lc(MONTHS[i])) || it.includes(lc(m)));
        return <div key={m} title={MONTHS[i]} className={`rounded-md border py-1.5 text-center text-[11px] font-medium ${active ? on : "border-transparent bg-muted/40 text-muted-foreground"}`}>{m}</div>;
      })}
    </div>
  );
}

function trendOf(note: string): "up" | "down" | "flat" {
  const t = lc(note);
  if (/(art[ıi]|yüksel|büyü|talep.*art|ivme|yükseli|olumlu|güçlü|rekor|patlama)/.test(t)) return "up";
  if (/(düş|azal|geriler|zay[ıi]f|durgun|olumsuz|yavaşla|daralma)/.test(t)) return "down";
  return "flat";
}
function SalesForecast({ items }: { items: { period: string; note: string }[] }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">—</p>;
  return (
    <div className="space-y-2">
      {items.map((f, i) => {
        const tr = trendOf(f.note);
        const m = tr === "up" ? { c: "bg-emerald-500/10 text-emerald-600", Icon: ArrowUpRight, lbl: "Artış" }
          : tr === "down" ? { c: "bg-red-500/10 text-red-600", Icon: ArrowDownRight, lbl: "Düşüş" }
          : { c: "bg-amber-500/10 text-amber-600", Icon: ArrowRight, lbl: "Yatay" };
        return (
          <div key={i} className="flex items-start gap-3 rounded-lg border p-2.5">
            <div className={`flex size-9 shrink-0 items-center justify-center rounded-full ${m.c}`}><m.Icon className="size-4" /></div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><span className="text-sm font-semibold">{f.period}</span><span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${m.c}`}>{m.lbl}</span></div>
              <p className="text-xs text-muted-foreground">{f.note}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AnalysisView({ r }: { r: AnalysisResult }) {
  return (
    <div className="space-y-4">
      {r.summary && <p className="rounded-lg border bg-muted/30 p-3 text-sm">{r.summary}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section icon={Tag} title="Anahtar Kelimeler"><Chips items={r.keywords} /></Section>
        <Section icon={TrendingUp} title="Trend Tahmini"><Bullets items={r.trends} /></Section>
        <Section icon={Megaphone} title="Pazarlama Stratejisi"><Bullets items={r.marketing} /></Section>
        <Section icon={ListTree} title="İçerik Hiyerarşisi"><Bullets items={r.contentHierarchy} /></Section>
        <Section icon={Search} title="SEO Optimizasyonu"><Bullets items={r.seo} /></Section>
        <Section icon={Bot} title="GEO Optimizasyonu"><Bullets items={r.geo} /></Section>
        <Section icon={PenLine} title="Humanizer Kalıpları"><Bullets items={r.humanizer} /></Section>
        <Section icon={LineChart} title="Satış Tahmini" wide><SalesForecast items={r.salesForecast} /></Section>
        <Section icon={Package} title="Stok Yığma Ayları" wide><MonthStrip items={r.stockMonths} tone="emerald" /></Section>
        <Section icon={CalendarDays} title="Dijital Pazarlama Ayları" wide><MonthStrip items={r.marketingMonths} tone="violet" /></Section>
      </div>
      <Section icon={LineChart} title="Sektör Analizi">
        {r.sector ? <p className="whitespace-pre-line text-sm text-muted-foreground">{r.sector}</p> : <p className="text-sm text-muted-foreground">—</p>}
      </Section>
    </div>
  );
}

const fmtDate = (d: Date | string) => new Date(d).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" });

/** Ürün Analizi tabı — kayıtlı analizi gösterir; yoksa AI ile üretir. MSC veya feed ürününe göre ortak.
 *  onGenerateContent verilirse: analizden sonra "bu strateji ile açıklama & SEO üret" butonu gösterilir. */
export function ProductAnalysisTab({ mscId, feedProductId, initial, onGenerateContent, productName }: AnalysisTarget & { initial?: AnalysisRow | null; onGenerateContent?: (opts: AiFillOptions) => Promise<void> | void; productName?: string }) {
  const target = React.useMemo<AnalysisTarget>(() => ({ mscId, feedProductId }), [mscId, feedProductId]);
  const [row, setRow] = React.useState<AnalysisRow | null>(initial ?? null);
  const [loading, setLoading] = React.useState(initial === undefined);
  const [running, setRunning] = React.useState(false);
  const [genBusy, setGenBusy] = React.useState(false);
  // #4 + #9: üretim popup'ı (ek talimat + iç linkleme).
  const [genOpen, setGenOpen] = React.useState(false);
  const [extra, setExtra] = React.useState("");
  const [linkOn, setLinkOn] = React.useState(false);
  const [candidates, setCandidates] = React.useState<{ id: string; name: string; url: string }[] | null>(null);
  const [picked, setPicked] = React.useState<string[]>([]);

  const openGen = () => { setGenOpen(true); if (candidates === null && mscId) listLinkableProducts(mscId).then(setCandidates); };
  const submitGen = async () => {
    const internalLinks = linkOn && candidates ? candidates.filter((c) => picked.includes(c.id)).map((c) => ({ name: c.name, url: c.url })) : [];
    setGenOpen(false); setGenBusy(true);
    try { await onGenerateContent?.({ extraInstructions: extra.trim() || undefined, internalLinks, persist: true }); } finally { setGenBusy(false); }
  };

  React.useEffect(() => {
    if (initial !== undefined) return; // sunucudan geldi
    let alive = true;
    getProductAnalysis(target).then((r) => { if (alive) { setRow(r); setLoading(false); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mscId, feedProductId]);

  const run = async () => {
    setRunning(true);
    const r = await runProductAnalysisAction(target);
    setRunning(false);
    if (r.ok && r.analysis) { setRow(r.analysis); toast.success("Analiz tamamlandı."); }
    else toast.error(r.error ?? "Analiz yapılamadı.");
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;

  if (!row) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-12 text-center">
        <Sparkles className="size-8 text-primary" />
        <div>
          <p className="font-medium">Bu ürün henüz analiz edilmedi</p>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Yapay zeka; trendleri, anahtar kelimeleri, pazarlama stratejisini, SEO/GEO ve sezonluk stok/pazarlama tahminlerini üretir. Bir kez üretilir, sonra burada saklanır.
          </p>
        </div>
        <Button onClick={run} disabled={running}>
          {running ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {running ? "Analiz ediliyor… (~30-60 sn)" : "Yapay Zeka ile Analiz Et"}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Son analiz: {fmtDate(row.updatedAt)}{row.model ? ` · ${row.model}` : ""}</p>
        <div className="flex items-center gap-2">
          {onGenerateContent && (
            <Button size="sm" onClick={openGen} disabled={genBusy || running}>
              {genBusy ? <Loader2 className="size-4 animate-spin" /> : <PenLine className="size-4" />}
              {genBusy ? "Üretiliyor…" : "Bu strateji ile açıklama & SEO üret"}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm"><Download className="size-4" /> Dışa Aktar</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => exportAnalysis("pdf", row.result, productName ?? "Ürün Analizi")}><Printer className="size-4" /> PDF (yazdır)</DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportAnalysis("word", row.result, productName ?? "Ürün Analizi")}><FileText className="size-4" /> Word (.doc)</DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportAnalysis("excel", row.result, productName ?? "Ürün Analizi")}><FileSpreadsheet className="size-4" /> Excel (.csv)</DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportAnalysis("mail", row.result, productName ?? "Ürün Analizi")}><Mail className="size-4" /> E-posta gönder</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" onClick={run} disabled={running || genBusy}>
            {running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            {running ? "Yenileniyor…" : "Yeniden Analiz Et"}
          </Button>
        </div>
      </div>
      <AnalysisView r={row.result} />

      <Modal open={genOpen} onClose={() => setGenOpen(false)} title="Açıklama & SEO Üret" className="max-w-lg">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Eklemek istedikleriniz <span className="font-normal text-muted-foreground">(opsiyonel)</span></label>
            <textarea value={extra} onChange={(e) => setExtra(e.target.value)} rows={3}
              placeholder="Örn. anahtar kelimelerde 'ofis kırtasiye' de kullan; teknik özelliklere ağırlık ver; resmi bir ton kullan…"
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm" />
            <p className="text-xs text-muted-foreground">AI bu talimatları stratejiyle birlikte öncelikli olarak uygular.</p>
          </div>

          <div className="rounded-lg border p-3">
            <label className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">İç linkleme</span>
              <Switch checked={linkOn} onCheckedChange={setLinkOn} />
            </label>
            <p className="mt-1 text-xs text-muted-foreground">AI açıklama içinde seçtiğiniz yayınlanmış ürünlere doğal iç link verir. <strong>Yalnız sitede canlı ürünler</strong> listelenir (aksi halde 404).</p>
            {linkOn && (
              <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded border p-1">
                {candidates === null ? <p className="p-2 text-xs text-muted-foreground">Yükleniyor…</p>
                  : candidates.length === 0 ? <p className="p-2 text-xs text-muted-foreground">Link verilebilecek yayınlanmış ürün yok.</p>
                  : candidates.map((c) => (
                    <label key={c.id} className="flex items-start gap-2 rounded px-1.5 py-1 text-xs hover:bg-accent">
                      <input type="checkbox" className="mt-0.5 size-3.5" checked={picked.includes(c.id)}
                        onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
                      <span className="min-w-0"><span className="font-medium">{c.name}</span><br /><span className="break-all text-muted-foreground">{c.url}</span></span>
                    </label>
                  ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setGenOpen(false)}>Vazgeç</Button>
            <Button size="sm" onClick={submitGen}><PenLine className="size-4" /> Üret</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
