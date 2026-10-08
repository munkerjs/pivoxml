"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Loader2, Play, RefreshCw, Save, Download, Truck, ImageOff, PackageX, Pencil, Ruler, Coins, AlertTriangle } from "lucide-react";
import type { DesiGridRow, DesiStatus, DesiSummary } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/Modal";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { confirmDialog } from "@/lib/confirm";
import type { DesiProgress } from "@/lib/desiAnalysis/queue";
import { MscFieldEditModal } from "../MscFieldEditModal";
import { bulkUnpublishFromChannel } from "../[id]/publishActions";
import {
  saveDesiSettingsAction, startDesiAnalysisAction, getDesiStatusAction, fetchDesiGrid, listDesiIdsAction, saveManualDims,
  applyExtraShippingAction, writeDimsToCardsAction, type DesiPageData, type DesiFilter,
} from "./actions";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const tl = (v: string | number | null | undefined) => (v == null || v === "" ? "—" : `₺${Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const dec = (v: string | null, d = 1) => (v == null ? null : Number(v).toLocaleString("tr-TR", { maximumFractionDigits: d }));
const STATUS: Record<DesiStatus, { label: string; variant: "destructive" | "secondary" | "success" | "outline"; cls?: string }> = {
  loss: { label: "Zarar", variant: "destructive" },
  low: { label: "Düşük Kâr", variant: "outline", cls: "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  profit: { label: "Kârlı", variant: "success" },
  unknown: { label: "Bilinmiyor", variant: "secondary" },
};
const SOURCE: Record<string, string> = { card: "Kart", manual: "Elle", ai: "AI", weight: "Ağırlık", unknown: "—" };
const SOURCE_HINT: Record<string, string> = {
  card: "Ürün kartındaki gerçek ölçü", manual: "Elle girdiğiniz ölçü", ai: "AI tahmini (paketli ölçü)",
  weight: "Yalnız ağırlık — hacim bilinmiyor, desi gerçekte daha yüksek olabilir", unknown: "Ölçü ve ağırlık yok",
};
const STALE_MS = 10 * 60_000;

export function DesiAnalysis({ initial }: { initial: DesiPageData }) {
  const [s, setS] = React.useState(initial.settings);
  const [keywordsText, setKeywordsText] = React.useState(initial.settings.bulkyKeywords.join(", "));
  const [saving, setSaving] = React.useState(false);
  const [progress, setProgress] = React.useState<DesiProgress | null>(null);
  const [summary, setSummary] = React.useState<DesiSummary | null>(null);
  const [filter, setFilter] = React.useState<DesiFilter>({});
  const [reloadKey, setReloadKey] = React.useState(0);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [dimRow, setDimRow] = React.useState<DesiGridRow | null>(null);
  const channelId = s.channelId;

  const running = !!progress && (progress.state === "queued" || progress.state === "running") && Date.now() - (progress.beatAt ?? progress.startedAt) < STALE_MS;
  const stale = !!progress && (progress.state === "queued" || progress.state === "running") && !running;

  const refreshStatus = React.useCallback(async () => {
    const r = await getDesiStatusAction(channelId).catch(() => null);
    if (!r) return;
    setProgress(r.progress);
    setSummary(r.summary);
  }, [channelId]);
  React.useEffect(() => { void refreshStatus(); }, [refreshStatus]);
  // Çalışırken 3 sn'de bir ilerleme; bitince tabloyu tazele.
  const wasRunning = React.useRef(false);
  React.useEffect(() => {
    if (!running) {
      if (wasRunning.current) { wasRunning.current = false; setReloadKey((k) => k + 1); }
      return;
    }
    wasRunning.current = true;
    const t = setInterval(() => { void refreshStatus(); }, 3000);
    return () => clearInterval(t);
  }, [running, refreshStatus]);

  const settingsPayload = () => ({ ...s, bulkyKeywords: keywordsText.split(/[,\n]/).map((k) => k.trim()).filter(Boolean) });
  const save = async (quiet = false) => {
    setSaving(true);
    try {
      const r = await saveDesiSettingsAction(settingsPayload());
      if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return false; }
      if (!quiet) toast.success("Ayarlar kaydedildi");
      return true;
    } finally { setSaving(false); }
  };
  const start = async (useAi: boolean) => {
    if (!(await save(true))) return;
    const r = await startDesiAnalysisAction(useAi);
    if (!r.ok) { toast.error(r.error ?? "Başlatılamadı"); return; }
    toast.success(useAi ? "Analiz başladı — gereken ürünler için AI ölçü tahmini yapılacak" : "Yeniden hesaplama başladı");
    await refreshStatus();
  };

  const fetcher = React.useCallback(async (q: DataGridQuery) => (channelId ? fetchDesiGrid(channelId, q, filter) : { rows: [], total: 0 }), [channelId, filter]);
  const setStatusFilter = (status?: DesiStatus) => { setFilter((f) => ({ ...f, status: f.status === status ? undefined : status })); setReloadKey((k) => k + 1); };
  const setSourceFilter = (source?: string) => { setFilter((f) => ({ ...f, source: f.source === source ? undefined : source })); setReloadKey((k) => k + 1); };
  const afterBulk = () => { setSelIds([]); setReloadKey((k) => k + 1); void refreshStatus(); };

  const addShipping = async () => {
    if (!channelId || !selIds.length) return;
    if (!(await confirmDialog({
      title: "Kargo farkını fiyata ekle",
      text: `Seçili ${selIds.length} üründe net kârı en az ₺${s.lowProfit} yapacak tutar, ürün kartının "Ek Kargo Ücreti" alanına eklenecek (KDV hariç, fiyata dahil edilir; tüm sitelerde geçerli). Fiyat artışı ${tl(s.threshold)} eşiğini aşarsa müşterinin kargo payı da hesaba katılır. Hedefi zaten tutturan ürünler atlanır. Sitelere birkaç dakika içinde gönderilir.`,
      confirmText: "Evet, fiyata ekle",
    }))) return;
    setBusy(true);
    try {
      const r = await applyExtraShippingAction(channelId, selIds);
      if (!r.ok) { toast.error(r.error ?? "Uygulanamadı"); return; }
      toast.success(`${r.updated ?? 0} ürüne toplam ${tl(r.total ?? 0)} ek kargo ücreti eklendi${r.skipped ? ` · ${r.skipped} ürün zaten hedefte` : ""}. Fiyatlar sitelere gidince "Yeniden Hesapla" ile güncel kârı görün.`);
      afterBulk();
    } finally { setBusy(false); }
  };
  const writeDims = async () => {
    if (!channelId || !selIds.length) return;
    if (!(await confirmDialog({ title: "Ölçüleri karta yaz", text: `Seçili ürünlerin AI/elle girilen ölçüleri ürün kartına yazılacak (kartında ağırlık boşsa ağırlık da). Kart ölçüsü zaten olan ve yalnız ağırlıkla hesaplanan ürünler atlanır.`, confirmText: "Karta yaz" }))) return;
    setBusy(true);
    try {
      const r = await writeDimsToCardsAction(channelId, selIds);
      toast.success(`${r.updated ?? 0} ürün kartına ölçü yazıldı${r.skipped ? ` · ${r.skipped} atlandı` : ""}`);
      afterBulk();
    } finally { setBusy(false); }
  };
  const unpublish = async () => {
    if (!channelId || !selIds.length) return;
    const site = initial.channels.find((c) => c.id === channelId)?.name ?? "site";
    if (!(await confirmDialog({ title: "Yayından kaldır", text: `Seçili ${selIds.length} ürün "${site}" sitesinden KALICI olarak silinecek. Ürün kartları pivoxml'de kalır. Devam edilsin mi?`, confirmText: "Evet, kaldır", danger: true }))) return;
    setBusy(true);
    let removed = 0, failed = 0;
    try {
      for (let i = 0; i < selIds.length; i += 5) {
        const r = await bulkUnpublishFromChannel(selIds.slice(i, i + 5), channelId);
        removed += r.removed; failed += r.failed;
      }
      toast.success(`${removed} ürün siteden kaldırıldı${failed ? ` · ${failed} başarısız` : ""}. Analizden düşmesi için "Yeniden Hesapla".`);
      afterBulk();
    } catch { toast.error(`İşlem yarıda kesildi — ${removed} ürün kaldırıldı.`); }
    finally { setBusy(false); }
  };

  const exportHref = channelId
    ? `/api/desi-analysis/export?${new URLSearchParams({ channelId, ...(filter.status ? { status: filter.status } : {}), ...(filter.source ? { source: filter.source } : {}) }).toString()}`
    : null;

  const columns = React.useMemo<ColumnDef<DesiGridRow, unknown>[]>(() => [
    { id: "image", header: "", enableSorting: false, size: 52, cell: ({ row }) => row.original.image
      ? <img src={row.original.image} alt="" loading="lazy" className="size-10 rounded border bg-white object-contain" />
      : <span className="flex size-10 items-center justify-center rounded border bg-muted text-muted-foreground"><ImageOff className="size-4" /></span> },
    { id: "name", header: "Ürün", cell: ({ row }) => (
      <div className="min-w-[220px] max-w-[340px]">
        <a href={`/msc/${row.original.mscId}`} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-medium text-primary hover:underline">{row.original.name}</a>
        <div className="truncate text-[11px] text-muted-foreground">{[row.original.sku, row.original.category].filter(Boolean).join(" · ")}</div>
      </div>) },
    { id: "dims", header: "Ölçü (cm)", enableSorting: false, cell: ({ row }) => {
      const r = row.original;
      return r.en && r.boy && r.yukseklik ? <span className="whitespace-nowrap tabular-nums">{dec(r.en)}×{dec(r.boy)}×{dec(r.yukseklik)}</span> : <span className="text-muted-foreground">—</span>;
    } },
    { id: "weight", header: "Ağırlık", enableSorting: false, cell: ({ row }) => row.original.weight ? <span className="whitespace-nowrap tabular-nums">{dec(row.original.weight, 2)} kg</span> : <span className="text-muted-foreground">—</span> },
    { id: "desi", header: "Desi", cell: ({ row }) => (
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <span className="tabular-nums font-medium">{dec(row.original.desi) ?? "—"}</span>
        <span title={SOURCE_HINT[row.original.desiSource]} className={`rounded px-1.5 py-0.5 text-[10px] ${row.original.desiSource === "weight" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground"}`}>{SOURCE[row.original.desiSource] ?? row.original.desiSource}</span>
      </div>) },
    { id: "shippingToUs", header: "Kargo (bize)", cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums" title={`Firma ücreti ${tl(row.original.shippingCost)} (KDV hariç); müşteri payı düşüldü`}>{tl(row.original.shippingToUs)}</span>) },
    { id: "salePrice", header: "Satış", cell: ({ row }) => <span className="whitespace-nowrap tabular-nums" title="Siteye son gönderilen fiyat (KDV dahil)">{tl(row.original.salePrice)}</span> },
    { id: "netCost", header: "Maliyet", cell: ({ row }) => <span className="whitespace-nowrap tabular-nums text-muted-foreground">{tl(row.original.netCost)}</span> },
    { id: "netProfit", header: "Net Kâr", cell: ({ row }) => {
      const v = row.original.netProfit == null ? null : Number(row.original.netProfit);
      return <span className={`whitespace-nowrap font-semibold tabular-nums ${v == null ? "text-muted-foreground" : v < 0 ? "text-destructive" : v < s.lowProfit ? "text-amber-600" : "text-emerald-600"}`}>{v == null ? "—" : `${v > 0 ? "+" : ""}${tl(v)}`}</span>;
    } },
    { id: "status", header: "Durum", enableSorting: false, cell: ({ row }) => { const st = STATUS[row.original.status]; return <Badge variant={st.variant} className={st.cls}>{st.label}</Badge>; } },
  ], [s.lowProfit]);

  const noChannels = initial.channels.length === 0, noCarriers = initial.carriers.length === 0;
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.processed / progress.total) * 100)) : 0;

  return (
    <div className="space-y-4">
      {(noChannels || noCarriers) && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <span>{noChannels ? "Aktif bir WooCommerce sitesi yok." : "Aktif kargo firması yok — Araçlar > Kargolar'dan desi tarifesi tanımlayın."}</span>
        </div>
      )}

      {/* Ayarlar */}
      <Card>
        <CardContent className="space-y-3 pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <label className="block text-xs lg:col-span-2">
              <span className="text-muted-foreground">Site</span>
              <select className={sel + " mt-1"} value={s.channelId ?? ""} onChange={(e) => {
                const c = initial.channels.find((x) => x.id === e.target.value);
                setS((p) => ({ ...p, channelId: e.target.value || null, threshold: c?.threshold ?? p.threshold }));
                setFilter({}); setReloadKey((k) => k + 1);
              }}>
                {initial.channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">Kargo firması</span>
              <select className={sel + " mt-1"} value={s.carrierId ?? ""} onChange={(e) => setS((p) => ({ ...p, carrierId: e.target.value || null }))}>
                {initial.carriers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.tiers ? "" : " (tarife yok)"}</option>)}
              </select>
            </label>
            <label className="block text-xs" title="Bu tutarın (KDV dahil) altındaki siparişlerde müşteri kargo ücreti öder">
              <span className="text-muted-foreground">Ücretsiz kargo eşiği (₺)</span>
              <Input type="number" min={0} className="mt-1" value={s.threshold} onChange={(e) => setS((p) => ({ ...p, threshold: Number(e.target.value) }))} />
            </label>
            <label className="block text-xs" title="Eşiğin altında müşteriden alınan kargo ücreti (KDV dahil)">
              <span className="text-muted-foreground">Müşteri kargo ücreti (₺)</span>
              <Input type="number" min={0} className="mt-1" value={s.customerFee} onChange={(e) => setS((p) => ({ ...p, customerFee: Number(e.target.value) }))} />
            </label>
            <label className="block text-xs" title="Bu tutarın altındaki net kâr 'Düşük Kâr' sayılır (KDV hariç)">
              <span className="text-muted-foreground">Düşük kâr eşiği (₺)</span>
              <Input type="number" className="mt-1" value={s.lowProfit} onChange={(e) => setS((p) => ({ ...p, lowProfit: Number(e.target.value) }))} />
            </label>
          </div>
          <details className="rounded-md border px-3 py-2 text-xs">
            <summary className="cursor-pointer text-muted-foreground">Hacimli ürün kelimeleri — ağırlığı olsa bile AI ile ölçülür ({keywordsText.split(/[,\n]/).filter((k) => k.trim()).length})</summary>
            <textarea className="mt-2 min-h-20 w-full rounded-md border bg-transparent p-2 text-xs" value={keywordsText} onChange={(e) => setKeywordsText(e.target.value)} />
            <p className="mt-1 text-[11px] text-muted-foreground">Virgülle ayırın. Ürün adı ya da kategorisi bunlardan birini içeriyorsa hacmi ağırlığından büyük olabilir diye AI&apos;a sorulur. Ağırlığı olmayan ürünler her zaman AI&apos;a gider.</p>
          </details>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={s.useAi} onCheckedChange={(v) => setS((p) => ({ ...p, useAi: v }))} />
              AI ile ölçü tahmini <span className="text-xs text-muted-foreground">(yalnız gereken ürünler · aylık AI kotasından düşer)</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={saving || running} onClick={() => save()}><Save className="size-4" /> Kaydet</Button>
              <Button variant="outline" size="sm" disabled={saving || running || noChannels || noCarriers} onClick={() => start(false)} title="AI'a gitmeden mevcut ölçü/tahminlerle yeniden hesaplar (fiyat veya ayar değişince)"><RefreshCw className="size-4" /> Yeniden Hesapla</Button>
              <Button size="sm" disabled={saving || running || noChannels || noCarriers} onClick={() => start(s.useAi)}><Play className="size-4" /> Analizi Başlat</Button>
            </div>
          </div>
          {(running || stale || progress?.state === "error" || (progress?.state === "done" && progress.note)) && (
            <div className={`space-y-1.5 rounded-lg border p-3 text-sm ${progress?.state === "error" || stale ? "border-destructive/30 bg-destructive/5" : "bg-muted/30"}`}>
              {running && <>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium"><Loader2 className="size-4 animate-spin" /> {progress!.state === "queued" ? "Sırada…" : "Analiz ediliyor…"}</span>
                  <span className="tabular-nums text-muted-foreground">{progress!.processed.toLocaleString("tr-TR")} / {progress!.total.toLocaleString("tr-TR")} · AI: {progress!.aiItems.toLocaleString("tr-TR")} ürün ({progress!.aiCalls} çağrı)</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
                {progress!.current && <p className="truncate text-xs text-muted-foreground">Şu an: {progress!.current}</p>}
              </>}
              {stale && <p>Önceki analiz yarıda kesildi (sunucu yeniden başlamış olabilir). Tekrar başlatın — yapılan AI tahminleri saklandığı için tekrar sorulmaz.</p>}
              {!running && !stale && progress?.note && <p className={progress.state === "error" ? "text-destructive" : "text-amber-700 dark:text-amber-400"}>{progress.note}</p>}
              {running && progress?.note && <p className="text-xs text-amber-700 dark:text-amber-400">{progress.note}</p>}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Özet */}
      {summary && summary.total > 0 && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <SummaryCard label="Analiz edilen" value={summary.total} active={!filter.status} onClick={() => setStatusFilter(undefined)} />
            <SummaryCard label="Zarar" value={summary.loss} sub={summary.loss ? `Toplam ${tl(summary.lossSum)} / sipariş` : undefined} tone="loss" active={filter.status === "loss"} onClick={() => setStatusFilter("loss")} />
            <SummaryCard label={`Düşük kâr (< ₺${s.lowProfit})`} value={summary.low} tone="low" active={filter.status === "low"} onClick={() => setStatusFilter("low")} />
            <SummaryCard label="Kârlı" value={summary.profit} tone="profit" active={filter.status === "profit"} onClick={() => setStatusFilter("profit")} />
            <SummaryCard label="Bilinmiyor" value={summary.unknown} sub="Ölçü/fiyat yok" active={filter.status === "unknown"} onClick={() => setStatusFilter("unknown")} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <Ruler className="size-3.5" /> Ölçü kaynağı:
            {(["card", "manual", "ai", "weight", "unknown"] as const).filter((k) => summary.bySource[k]).map((k) => (
              <button key={k} type="button" title={SOURCE_HINT[k]} onClick={() => setSourceFilter(k)}
                className={`rounded-full border px-2 py-0.5 hover:bg-accent ${filter.source === k ? "border-primary bg-primary/10 text-foreground" : ""}`}>
                {SOURCE[k] === "—" ? "Bilinmiyor" : SOURCE[k]}: {summary.bySource[k].toLocaleString("tr-TR")}
              </button>
            ))}
            {summary.computedAt && <span className="ml-auto">Son hesap: {new Date(summary.computedAt).toLocaleString("tr-TR")}</span>}
          </div>
        </div>
      )}
      {summary && summary.total === 0 && !running && (
        <Card><CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
          <Truck className="size-8" />
          <p>Bu site için henüz analiz yok. Ayarları kontrol edip <strong>Analizi Başlat</strong>&apos;a basın.</p>
        </CardContent></Card>
      )}

      {/* Seçim çubuğu */}
      {selIds.length > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-background/95 p-2 shadow-sm backdrop-blur">
          <span className="px-1 text-sm font-medium">{selIds.length.toLocaleString("tr-TR")} ürün seçili</span>
          <Button size="sm" disabled={busy} onClick={addShipping}><Coins className="size-4" /> Kargo farkını fiyata ekle</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditOpen(true)}><Pencil className="size-4" /> Ürün İşlemleri</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={writeDims}><Ruler className="size-4" /> Ölçüleri karta yaz</Button>
          <Button size="sm" variant="outline" disabled={busy} className="text-destructive" onClick={unpublish}><PackageX className="size-4" /> Yayından kaldır</Button>
          {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        </div>
      )}

      {channelId && (
        <DataGrid<DesiGridRow>
          columns={columns}
          fetcher={fetcher}
          getRowId={(r) => r.mscId}
          reloadKey={reloadKey}
          enableSelection
          onSelectionChange={setSelIds}
          onSelectAllMatching={(search) => listDesiIdsAction(channelId, search, filter)}
          searchPlaceholder="Ürün adı / SKU / kategori ara…"
          defaultSort={[{ id: "netProfit", desc: false }]}
          rowActions={(r) => [
            { label: "Ölçüyü düzenle", onClick: () => setDimRow(r) },
            { label: "Ürün kartını aç", onClick: () => { window.open(`/msc/${r.mscId}`, "_blank"); } },
          ]}
          toolbarExtra={() => exportHref ? (
            <Button asChild variant="outline" size="sm"><a href={exportHref}><Download className="size-4" /> Excel</a></Button>
          ) : null}
        />
      )}

      <MscFieldEditModal open={editOpen} onClose={() => setEditOpen(false)} mscIds={selIds} title={`Ürün İşlemleri (${selIds.length} ürün)`}
        initial={[{ field: "marginValue" }]} onDone={() => afterBulk()} />
      <DimsModal row={dimRow} onClose={() => setDimRow(null)} onSave={async (d) => {
        if (!channelId || !dimRow) return;
        const r = await saveManualDims(channelId, dimRow.mscId, d);
        if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi"); return; }
        toast.success("Ölçü kaydedildi ve yeniden hesaplandı");
        setDimRow(null); setReloadKey((k) => k + 1); void refreshStatus();
      }} />
    </div>
  );
}

function SummaryCard({ label, value, sub, tone, active, onClick }: { label: string; value: number; sub?: string; tone?: "loss" | "low" | "profit"; active?: boolean; onClick: () => void }) {
  const color = tone === "loss" ? "text-destructive" : tone === "low" ? "text-amber-600" : tone === "profit" ? "text-emerald-600" : "";
  return (
    <button type="button" onClick={onClick} className={`rounded-xl border bg-card p-3 text-left transition-colors hover:bg-accent ${active ? "ring-2 ring-primary/40" : ""}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-bold tabular-nums ${color}`}>{value.toLocaleString("tr-TR")}</div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
    </button>
  );
}

function DimsModal({ row, onClose, onSave }: { row: DesiGridRow | null; onClose: () => void; onSave: (d: { en: number; boy: number; yukseklik: number; weight: number | null }) => Promise<void> }) {
  const [v, setV] = React.useState({ en: "", boy: "", yukseklik: "", weight: "" });
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { if (row) setV({ en: row.en ?? "", boy: row.boy ?? "", yukseklik: row.yukseklik ?? "", weight: row.weight ?? "" }); }, [row]);
  const desi = (() => { const e = Number(v.en), b = Number(v.boy), y = Number(v.yukseklik), w = Number(v.weight) || 0; return e > 0 && b > 0 && y > 0 ? Math.max((e * b * y) / 3000, w) : null; })();
  return (
    <Modal open={!!row} onClose={() => !saving && onClose()} title="Ölçüyü düzenle" className="max-w-md">
      {row && (
        <div className="space-y-3">
          <p className="text-sm font-medium">{row.name}</p>
          <p className="text-xs text-muted-foreground">Kargoya verilen PAKETLİ halin ölçüleri. Kaydedilen değer AI tahmininin önüne geçer; ürün kartına yazmak için listeden &quot;Ölçüleri karta yaz&quot;.</p>
          <div className="grid grid-cols-4 gap-2">
            {(["en", "boy", "yukseklik", "weight"] as const).map((k) => (
              <label key={k} className="block text-xs">
                <span className="text-muted-foreground">{k === "en" ? "En (cm)" : k === "boy" ? "Boy (cm)" : k === "yukseklik" ? "Yük. (cm)" : "Kg"}</span>
                <Input type="number" min={0} step="0.1" className="mt-1" value={v[k]} onChange={(e) => setV((p) => ({ ...p, [k]: e.target.value }))} />
              </label>
            ))}
          </div>
          <p className="text-sm">Desi: <strong className="tabular-nums">{desi == null ? "—" : desi.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}</strong></p>
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button variant="outline" onClick={onClose} disabled={saving}>Vazgeç</Button>
            <Button disabled={saving || desi == null} onClick={async () => {
              setSaving(true);
              try { await onSave({ en: Number(v.en), boy: Number(v.boy), yukseklik: Number(v.yukseklik), weight: v.weight === "" ? null : Number(v.weight) }); }
              finally { setSaving(false); }
            }}>{saving ? <Loader2 className="size-4 animate-spin" /> : null} Kaydet</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
