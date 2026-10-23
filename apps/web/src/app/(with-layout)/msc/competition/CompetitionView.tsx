"use client";
// Rekabet Analizi: tedarikçiler arası aynı ürün grupları, en uygun net maliyet, makas ve eşleşme gerekçeleri.
// Yalnız analiz — ürün kartlarına dokunmaz. Kararlar (Doğru / Bu grupta değil) bir sonraki analizde gruplara yansır.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Loader2, RefreshCw, Trophy, Layers, Percent, TrendingDown, ImageIcon, Check, X, ExternalLink, AlertTriangle, Clock, Save, Coins, PackageX, Link2 } from "lucide-react";
import type { CompetitionGroupRow, CompetitionSummary, CompetitionFilters, CompetitionMemberDetail, CompetitionLinkDetail, CompetitionSettings } from "@velocity/db";
import type { CompetitionProgress } from "@/lib/competition/queue";
import { DataGrid } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { InfoTip } from "@/components/ui/InfoTip";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { MscFacets, MscFilters } from "@velocity/db";
import { MscFilterPanel, EMPTY as MSC_EMPTY, toFilters as mscToFilters, type Draft as MscDraft } from "../MscFilterPanel";
import { fetchMscFacets } from "../actions";
import { ManualMatchModal, TrendBadge } from "./ManualMatchModal";
import { PendingReview } from "./PendingReview";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { confirmDialog } from "@/lib/confirm";
import {
  fetchCompetitionPage, getCompetitionSummaryAction, getCompetitionDetail, decidePairAction, removeMemberAction,
  startCompetitionAction, getCompetitionProgressAction, saveCompetitionSettingsAction,
} from "./actions";

const tl = (n: number | null | undefined) => (n == null ? "—" : `₺${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const pct = (n: number | null | undefined) => (n == null ? "—" : `%${n.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`);
const ago = (iso: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "henüz yok");

const CONF: Record<string, { label: string; cls: string; hint: string }> = {
  manual: { label: "Manuel", cls: "bg-indigo-600 text-white", hint: "Sen muadil olarak bağladın" },
  confirmed: { label: "Onaylı", cls: "bg-emerald-600 text-white", hint: "Sen onayladın" },
  gtin: { label: "Kesin", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300", hint: "Barkod aynı" },
  model: { label: "Güçlü", cls: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300", hint: "Model kodu / üretici no aynı" },
  name: { label: "Benzer ad", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300", hint: "Ad ve marka çok benzer" },
  ai: { label: "AI", cls: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300", hint: "AI hakemi aynı ürün dedi" },
};
const METHOD: Record<string, string> = { gtin: "Barkod", model: "Model kodu", name: "Ad benzerliği" };
const STATUS: Record<string, string> = { auto: "Otomatik", ai_yes: "AI: aynı", ai_no: "AI: farklı", confirmed: "Onaylandı", rejected: "Reddedildi" };

interface Draft { supplierKey: string; brand: string; confidence: string; minSpread: string; onlyMsc: boolean; onlyCheaper: boolean; onlyBackup: boolean; onlyManual: boolean }
const EMPTY: Draft = { supplierKey: "", brand: "", confidence: "", minSpread: "", onlyMsc: false, onlyCheaper: false, onlyBackup: false, onlyManual: false };
const toFilters = (d: Draft): CompetitionFilters => ({
  supplierKey: d.supplierKey || undefined, brand: d.brand || undefined, confidence: d.confidence || undefined,
  minSpread: d.minSpread ? Number(d.minSpread.replace(",", ".")) || undefined : undefined, onlyMsc: d.onlyMsc || undefined, onlyCheaper: d.onlyCheaper || undefined,
  onlyBackup: d.onlyBackup || undefined, onlyManual: d.onlyManual || undefined,
});

export function CompetitionView({ summary: initialSummary, initial, initialProgress, initialSettings }: {
  summary: CompetitionSummary; initial: { rows: CompetitionGroupRow[]; total: number }; initialProgress: CompetitionProgress | null; initialSettings: CompetitionSettings;
}) {
  const [summary, setSummary] = React.useState(initialSummary);
  const [progress, setProgress] = React.useState(initialProgress);
  const [draft, setDraft] = React.useState<Draft>(EMPTY);
  const [filters, setFilters] = React.useState<CompetitionFilters>({});
  // Yayınlanan Ürünler filtreleri (kart filtreleri) — doluysa yalnız eşleşen kartların grupları.
  const [mscDraft, setMscDraft] = React.useState<MscDraft>(MSC_EMPTY);
  const [mscFilters, setMscFilters] = React.useState<MscFilters>({});
  const [facets, setFacets] = React.useState<MscFacets | null>(null);
  React.useEffect(() => { fetchMscFacets().then(setFacets).catch(() => {}); }, []);
  const applyMscDraft = (d: MscDraft) => { setMscDraft(d); setMscFilters(mscToFilters(d)); setReloadKey((k) => k + 1); };
  const [reloadKey, setReloadKey] = React.useState(0);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [includeOos, setIncludeOos] = React.useState(false);
  const [view, setView] = React.useState<"groups" | "pending">("groups");
  const [manualOpen, setManualOpen] = React.useState(false);
  const running = progress?.state === "running" || progress?.state === "queued";

  // Analiz sürerken ilerlemeyi izle; bitince özet + grid tazelenir.
  React.useEffect(() => {
    if (!running) return;
    const h = setInterval(async () => {
      const p = await getCompetitionProgressAction().catch(() => null);
      setProgress(p);
      if (p && p.state !== "running" && p.state !== "queued") {
        clearInterval(h);
        const s = await getCompetitionSummaryAction().catch(() => null);
        if (s) setSummary(s);
        setReloadKey((k) => k + 1);
        if (p.state === "done") toast.success("Rekabet analizi tamamlandı.");
        else if (p.state === "error") toast.error(`Analiz hata verdi: ${p.error ?? ""}`);
      }
    }, 2500);
    return () => clearInterval(h);
  }, [running]);

  const start = async (mode: "full" | "incremental") => {
    const r = await startCompetitionAction(mode);
    if (!r.ok) { toast.error(r.error ?? "Başlatılamadı."); return; }
    toast.info(r.queued ? "Analiz başlatıldı — büyük katalogda birkaç dakika sürebilir." : "Analiz zaten sırada / çalışıyor.");
    setProgress({ state: "queued", mode, phase: "Sırada", done: 0, total: 0, startedAt: Date.now(), finishedAt: null });
  };

  const columns = React.useMemo<ColumnDef<CompetitionGroupRow, unknown>[]>(() => [
    {
      id: "title", accessorKey: "title", header: "Ürün",
      cell: ({ row }) => {
        const g = row.original;
        return (
          <button type="button" onClick={() => setDetailId(g.id)} className="flex min-w-[260px] items-center gap-2 text-left">
            <span className="relative block size-11 shrink-0 overflow-hidden rounded border bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {g.image ? <img src={g.image} alt="" className="absolute inset-0 h-full w-full object-contain p-0.5" loading="lazy" /> : <span className="absolute inset-0 flex items-center justify-center"><ImageIcon className="size-4 text-muted-foreground" /></span>}
            </span>
            <span className="min-w-0">
              <span className="line-clamp-2 font-medium text-primary hover:underline">{g.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{[g.brand, g.category].filter(Boolean).join(" · ") || "—"}{g.mixed ? " · ⚠ karışık" : ""}</span>
            </span>
          </button>
        );
      },
    },
    { id: "suppliers", accessorKey: "supplierCount", header: "Tedarikçi", cell: ({ row }) => <span className="tabular-nums">{row.original.supplierCount}</span> },
    {
      id: "min", accessorKey: "minCost", header: "En uygun (net)",
      cell: ({ row }) => {
        const g = row.original; const v = includeOos ? g.minCostAny : g.minCost;
        return <div className="min-w-[130px]"><div className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{tl(v)}</div><div className="flex items-center gap-1 text-xs text-muted-foreground"><Trophy className="size-3" /> {g.bestSupplier ?? "—"}</div></div>;
      },
    },
    { id: "max", accessorKey: "maxCost", header: "En yüksek", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{tl(row.original.maxCost)}</span> },
    {
      id: "spread", accessorKey: "spreadPct", header: "Makas",
      cell: ({ row }) => { const v = row.original.spreadPct; return <span className={`tabular-nums font-medium ${v != null && v >= 20 ? "text-amber-600" : ""}`}>{pct(v)}</span>; },
    },
    {
      id: "saving", accessorKey: "saving", header: "Senin tedarikçin",
      cell: ({ row }) => {
        const g = row.original;
        if (!g.mscId) return <span className="text-xs text-muted-foreground">Kartın yok</span>;
        return (
          <div className="min-w-[150px] text-xs">
            <div className="truncate">{g.currentSupplier ?? "—"} · <span className="tabular-nums">{tl(g.currentCost)}</span></div>
            {g.saving != null && g.saving > 0
              ? <div className="font-medium text-emerald-700 dark:text-emerald-400">{tl(g.saving)} daha ucuzu var</div>
              : <div className="text-muted-foreground">En uygun sende</div>}
            {g.backupSupplier && <div className="mt-0.5 rounded bg-amber-100 px-1 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300" title="Tedarikçinde stok bitti">⚠ Stok yok · Yedek: {g.backupSupplier} {tl(g.backupCost)} ({g.backupStock} adet)</div>}
          </div>
        );
      },
    },
    {
      id: "impact", accessorKey: "impact30d", header: "Kâr etkisi (30g)",
      cell: ({ row }) => {
        const g = row.original;
        if (!g.mscId) return <span className="text-xs text-muted-foreground">—</span>;
        return (
          <div className="min-w-[110px] text-xs" title="Son 30 günde sattığın adet × en ucuz stoklu tedarikçiyle birim fark (KDV hariç)">
            <div className={`font-semibold tabular-nums ${g.impact30d ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>{g.impact30d ? `+${tl(g.impact30d)}` : "—"}</div>
            <div className="text-muted-foreground">{(g.sold30d ?? 0).toLocaleString("tr-TR")} adet satıldı</div>
          </div>
        );
      },
    },
    {
      id: "confidence", accessorKey: "confidence", header: "Güven", enableSorting: false,
      cell: ({ row }) => {
        const c = CONF[row.original.confidence] ?? CONF.name;
        return (
          <span className="flex flex-wrap gap-1">
            <span title={c.hint} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${c.cls}`}>{c.label}</span>
            {row.original.hasManual && row.original.confidence !== "manual" && <span title={CONF.manual.hint} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${CONF.manual.cls}`}>Manuel</span>}
          </span>
        );
      },
    },
  ], [includeOos]);

  const activeCount = Object.values(toFilters(draft)).filter((v) => v !== undefined).length + Object.values(mscToFilters(mscDraft)).filter((v) => v !== undefined).length;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const competitionFields = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Tedarikçi</Label><SearchSelect value={draft.supplierKey} onChange={(v) => set("supplierKey", v)} options={summary.suppliers.map((s) => ({ value: s.key, label: s.name }))} /></div>
      <div className="space-y-1.5"><Label>Marka</Label><SearchSelect value={draft.brand} onChange={(v) => set("brand", v)} options={summary.brands.map((b) => ({ value: b, label: b }))} /></div>
      <div className="space-y-1.5"><Label>Eşleşme güveni</Label>
        <SearchSelect value={draft.confidence} onChange={(v) => set("confidence", v)} options={Object.entries(CONF).map(([k, c]) => ({ value: k, label: `${c.label} — ${c.hint}` }))} />
      </div>
      <div className="space-y-1.5"><Label>En az fiyat makası (%)</Label><Input inputMode="decimal" value={draft.minSpread} onChange={(e) => set("minSpread", e.target.value)} placeholder="ör. 10" /></div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label className="text-sm">Yalnız kartı olanlar</Label><Switch checked={draft.onlyMsc} onCheckedChange={(v) => set("onlyMsc", v)} /></div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label className="text-sm">Daha ucuz tedarikçisi olanlar</Label><Switch checked={draft.onlyCheaper} onCheckedChange={(v) => set("onlyCheaper", v)} /></div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label className="text-sm">Stok yedeği olanlar (tedarikçinde bitti)</Label><Switch checked={draft.onlyBackup} onCheckedChange={(v) => set("onlyBackup", v)} /></div>
      <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label className="text-sm">Manuel eşleşmeler (muadil)</Label><Switch checked={draft.onlyManual} onCheckedChange={(v) => set("onlyManual", v)} /></div>
    </div>
  );
  const filtersSlot = (
    <Tabs defaultValue="competition" className="w-full">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="competition">Rekabet</TabsTrigger>
        <TabsTrigger value="products">Ürün filtreleri</TabsTrigger>
      </TabsList>
      <TabsContent value="competition" className="pt-3">{competitionFields}</TabsContent>
      <TabsContent value="products" className="space-y-2 pt-3">
        <p className="text-xs text-muted-foreground">Yayınlanan Ürünler&apos;deki filtrelerin aynısı; yalnız <strong>kartı olan</strong> ürünlerin grupları listelenir.</p>
        {facets
          ? <MscFilterPanel draft={mscDraft} setDraft={setMscDraft} applyDraft={applyMscDraft} facets={facets} eff={mscToFilters(mscDraft)} sold />
          : <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
      </TabsContent>
    </Tabs>
  );

  return (
    <div className="space-y-4">
      <p className="max-w-4xl text-sm text-muted-foreground">
        Tedarikçi feed&apos;lerindeki aynı ürünler barkod, model kodu, üretici numarası ve ad benzerliğiyle eşleştirilir; adet/ölçü/renk/varyant çelişkisi olanlar elenir,
        belirsizler AI hakemine sorulur. Fiyatlar XML&apos;den gelen <strong>net maliyettir</strong> (TL, KDV hariç, iskontolar dahil). Yalnız analiz — ürünlerine dokunulmaz.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <Stat icon={<Layers className="size-5" />} label="Birden çok tedarikçide bulunan ürün" value={summary.groups.toLocaleString("tr-TR")} sub={`${summary.products.toLocaleString("tr-TR")} tedarikçi ürünü · ${summary.manualCount} manuel`} />
        <Stat icon={<Coins className="size-5" />} label="Kâr etkisi (son 30 gün)" value={summary.impactTotal ? `+${tl(summary.impactTotal)}` : "—"} sub={`${summary.impactCount} sattığın üründe, en ucuzdan alsaydın`} tone="good" />
        <Stat icon={<TrendingDown className="size-5" />} label="Daha ucuz tedarikçisi olan kartın" value={summary.cheaperCount.toLocaleString("tr-TR")} sub={`Toplam fark ${tl(summary.cheaperSaving)} (birim başı)`} />
        <Stat icon={<PackageX className="size-5" />} label="Stok yedeği" value={summary.backupCount.toLocaleString("tr-TR")} sub="Tedarikçinde bitti, başkasında var" tone={summary.backupCount ? "warn" : undefined} />
        <Stat icon={<Percent className="size-5" />} label="Ortalama fiyat makası" value={pct(summary.avgSpread)} sub="En ucuz ↔ en pahalı tedarikçi" />
        <Stat icon={<RefreshCw className="size-5" />} label="Son analiz" value={ago(summary.lastRunAt)} sub={`Tam tarama: ${ago(summary.lastFullAt)}`} />
      </div>

      {running && progress && (
        <div className="rounded-lg border bg-muted/30 p-3 text-sm">
          <div className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> <strong>{progress.phase}</strong> <span className="text-muted-foreground">({progress.mode === "full" ? "tam tarama" : "değişenler"})</span></div>
          {progress.total > 0 && <div className="mt-2 h-1.5 overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, (progress.done / progress.total) * 100)}%` }} /></div>}
          {progress.stats && <div className="mt-1 text-xs text-muted-foreground tabular-nums">{progress.stats.terms ?? 0} ürün · {progress.stats.pairs ?? 0} aday çift · {progress.stats.accepted ?? 0} eşleşme · {progress.stats.ai ?? 0} belirsiz</div>}
        </div>
      )}
      {!running && progress?.state === "error" && <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"><AlertTriangle className="size-4" /> Son analiz hata verdi: {progress.error}</div>}
      {summary.groups === 0 && !running && (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm">
          Henüz analiz yapılmadı. İlk tam tarama tüm tedarikçi havuzunu tarar (büyük katalogda 10–30 dk sürebilir); sonrasında her feed güncellemesinde değişenler ve her gece tamamı otomatik analiz edilir.
          <div className="mt-3"><Button onClick={() => start("full")}><RefreshCw className="size-4" /> İlk analizi başlat</Button></div>
        </div>
      )}

      <Tabs value={view} onValueChange={(v) => setView(v as "groups" | "pending")}>
        <TabsList>
          <TabsTrigger value="groups">Gruplar</TabsTrigger>
          <TabsTrigger value="pending">Onay bekleyenler {summary.pendingCount > 0 && <span className="ml-1 rounded-full bg-amber-500 px-1.5 text-xs text-white">{summary.pendingCount.toLocaleString("tr-TR")}</span>}</TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="pt-3"><PendingReview onDecided={() => setReloadKey((k) => k + 1)} /></TabsContent>
        <TabsContent value="groups" className="pt-3">
      <DataGrid<CompetitionGroupRow>
        columns={columns}
        fetcher={(q) => fetchCompetitionPage(q, filters, mscFilters)}
        getRowId={(r) => r.id}
        initialData={initial}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün, marka, SKU, barkod…"
        defaultSort={[{ id: "spread", desc: true }]}
        filtersSlot={filtersSlot}
        activeFilterCount={activeCount}
        onApplyFilters={() => { setFilters(toFilters(draft)); setMscFilters(mscToFilters(mscDraft)); setReloadKey((k) => k + 1); }}
        onClearFilters={() => { setDraft(EMPTY); setFilters({}); setMscDraft(MSC_EMPTY); setMscFilters({}); setReloadKey((k) => k + 1); }}
        toolbarExtra={() => (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm"><Switch checked={includeOos} onCheckedChange={setIncludeOos} /> Stoksuzları en uygun say</label>
            <Button variant="outline" size="sm" onClick={() => setManualOpen(true)} title="Ürününü diğer tedarikçilerdeki muadilleriyle elle eşleştir"><Link2 className="size-4" /> Manuel eşleştir</Button>
            <SyncSettings initial={initialSettings} lastRunAt={summary.lastRunAt} lastFullAt={summary.lastFullAt} running={running} onRun={start} />
            <Button variant="outline" size="sm" disabled={running} onClick={() => start("incremental")} title="Son analizden beri değişen ürünler"><RefreshCw className="size-4" /> Değişenleri analiz et</Button>
            <Button size="sm" disabled={running} onClick={async () => { if (await confirmDialog({ title: "Tam tarama", text: "Tüm tedarikçi havuzu baştan taranır; büyük katalogda 10–30 dk sürebilir.", confirmText: "Başlat" })) start("full"); }}>
              {running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Tam tarama
            </Button>
          </div>
        )}
        onRowClick={(r) => setDetailId(r.id)}
      />
        </TabsContent>
      </Tabs>
      <ManualMatchModal open={manualOpen} onClose={() => setManualOpen(false)} onChanged={() => setReloadKey((k) => k + 1)} />

      {detailId && <DetailModal id={detailId} onClose={() => setDetailId(null)} onChanged={() => setReloadKey((k) => k + 1)} />}
    </div>
  );
}

function DetailModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [data, setData] = React.useState<Awaited<ReturnType<typeof getCompetitionDetail>> | "loading">("loading");
  const [busy, setBusy] = React.useState<string | null>(null);
  const load = React.useCallback(() => getCompetitionDetail(id).then((d) => setData(d)).catch(() => setData(null)), [id]);
  React.useEffect(() => { load(); }, [load]);

  const g = data && data !== "loading" ? data.group : null;
  const members = data && data !== "loading" ? data.members : [];
  const links = data && data !== "loading" ? data.links : [];
  const best = members.find((m) => m.isBest) ?? members[0];
  const trends = data && data !== "loading" ? data.trends : {};
  const [muadilBase, setMuadilBase] = React.useState<string | null>(null);
  const linksOf = (fp: string) => links.filter((l) => l.a === fp || l.b === fp);

  const confirm = async (m: CompetitionMemberDetail) => {
    if (!best || m.feedProductId === best.feedProductId) return;
    setBusy(m.feedProductId);
    const r = await decidePairAction(best.feedProductId, m.feedProductId, true);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    toast.success("Onaylandı — sonraki analizde 'Onaylı' olarak kalır.");
    load();
  };
  const decide = async (l: CompetitionLinkDetail, same: boolean) => {
    const key = `${l.a}|${l.b}`;
    setBusy(key);
    const r = await decidePairAction(l.a, l.b, same);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    toast.success(same ? "Eşleşme onaylandı." : "Eşleşme reddedildi — bu iki ürün bir daha eşleştirilmez.");
    onChanged(); load();
  };
  const byId = new Map(members.map((m) => [m.feedProductId, m]));
  // Gruptaki doğrudan eşleşme çiftleri (kenarlar): en zayıftan güçlüye — önce kontrol edilmesi gerekenler.
  const RANK: Record<string, number> = { confirmed: 5, gtin: 4, model: 3, name: 2, ai: 1 };
  const kindOf = (l: CompetitionLinkDetail) => (l.status === "confirmed" ? "confirmed" : l.status === "ai_yes" ? "ai" : l.method);
  const pairs = links.filter((l) => byId.has(l.a) && byId.has(l.b) && l.status !== "rejected" && l.status !== "ai_no")
    .sort((x, y) => (RANK[kindOf(x)] ?? 0) - (RANK[kindOf(y)] ?? 0));
  const weakest = pairs[0];
  const remove = async (m: CompetitionMemberDetail) => {
    if (!g) return;
    setBusy(m.feedProductId);
    const r = await removeMemberAction(g.id, m.feedProductId);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    toast.success("Gruptan çıkarıldı — bu eşleşme bir daha önerilmez.");
    onChanged(); load();
  };

  return (
    <Modal open onClose={onClose} title={g?.title ?? "Rekabet detayı"} className="w-[96vw] max-w-[1300px]">
      {data === "loading" ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        : !g ? <div className="py-10 text-center text-sm text-muted-foreground">Grup bulunamadı (analiz yenilenmiş olabilir).</div>
        : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Mini label="En uygun (stokta)" value={tl(g.minCost)} sub={g.bestSupplier ?? ""} tone="good" />
              <Mini label="Ortalama" value={tl(g.avgCost)} />
              <Mini label="En yüksek" value={tl(g.maxCost)} />
              <Mini label="Makas" value={pct(g.spreadPct)} />
              <Mini label="Güven" value={(CONF[g.confidence] ?? CONF.name).label} sub={(CONF[g.confidence] ?? CONF.name).hint} />
            </div>
            {g.mixed && <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm text-amber-800 dark:text-amber-300"><AlertTriangle className="size-4" /> Bu grupta birbiriyle çelişen üyeler olabilir — yanlış olanı “Bu grupta değil” ile çıkarın.</div>}
            <div className="rounded-lg border border-sky-300/60 bg-sky-50/60 p-3 text-sm dark:border-sky-900 dark:bg-sky-950/30">
              <div className="font-semibold">Bu güven neden verildi?</div>
              <p className="mt-0.5 text-muted-foreground">
                Grubun güveni, gruptaki <strong>en zayıf eşleşmeye</strong> göre belirlenir: <strong>{(CONF[g.confidence] ?? CONF.name).label}</strong> — {(CONF[g.confidence] ?? CONF.name).hint}.
                {weakest && <> En zayıf halka: <strong>{byId.get(weakest.a)?.supplierName}</strong> ↔ <strong>{byId.get(weakest.b)?.supplierName}</strong> — {weakest.aiReason || weakest.reasons.join(", ")}.</>}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Kesin = barkod aynı · Güçlü = model kodu / üretici numarası aynı · Benzer ad = marka aynı, ad çok benzer · AI = yapay zekâ aynı ürün dedi · Onaylı = sen onayladın. Adet, ölçü, renk/varyant ya da set farkı olan çiftler hiçbir zaman eşleşmez.</p>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-semibold">Hangi ürün hangisiyle eşleşti? <span className="font-normal text-muted-foreground">({pairs.length} eşleşme — en zayıftan güçlüye)</span></div>
              {pairs.map((l) => {
                const A = byId.get(l.a)!, B = byId.get(l.b)!, k = kindOf(l), c = CONF[k] ?? CONF.name;
                const busyKey = `${l.a}|${l.b}`;
                return (
                  <div key={busyKey} className="rounded-lg border p-3">
                    <div className="grid items-stretch gap-2 md:grid-cols-[1fr_auto_1fr]">
                      <PairSide m={A} />
                      <div className="flex flex-col items-center justify-center gap-1 px-2 text-center">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${c.cls}`}>{c.label}</span>
                        <span className="text-lg leading-none text-muted-foreground">⇄</span>
                        <span className="text-[11px] text-muted-foreground">{METHOD[l.method] ?? l.method}{l.score ? ` · %${Math.round(l.score * 100)}` : ""}</span>
                      </div>
                      <PairSide m={B} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                      <div className="text-xs"><span className="font-medium">Gerekçe:</span> {[...l.reasons, l.aiReason ? `AI: ${l.aiReason}` : ""].filter(Boolean).join(" · ") || "—"} <span className="text-muted-foreground">({STATUS[l.status] ?? l.status})</span></div>
                      <div className="flex gap-1">
                        {l.status !== "confirmed" && <Button variant="outline" size="sm" disabled={busy === busyKey} onClick={() => decide(l, true)}><Check className="size-4" /> Doğru</Button>}
                        <Button variant="outline" size="sm" className="text-destructive" disabled={busy === busyKey} onClick={() => decide(l, false)}><X className="size-4" /> Yanlış</Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setMuadilBase((members.find((m) => m.mscId) ?? best)?.feedProductId ?? null)} title="Bu ürüne diğer tedarikçilerden muadil bağla"><Link2 className="size-4" /> Muadil ekle</Button>
            </div>
            {g.mscId && <div className="text-sm">Senin kartın: <Link href={`/msc/${g.mscId}`} className="inline-flex items-center gap-1 text-primary hover:underline">ürün kartını aç <ExternalLink className="size-3" /></Link> · şu anki tedarikçi <strong>{g.currentSupplier}</strong> ({tl(g.currentCost)}){g.saving ? <> · <span className="font-medium text-emerald-700 dark:text-emerald-400">{tl(g.saving)} daha ucuzu var</span></> : null}</div>}

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[1050px] text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr><th className="px-3 py-2">Tedarikçi / Ürün</th><th className="px-3 py-2 text-right">Liste fiyatı</th><th className="px-3 py-2 text-right">TL karşılığı</th><th className="px-3 py-2">İskonto</th><th className="px-3 py-2 text-right">Net maliyet</th><th className="px-3 py-2 text-right">Stok</th><th className="px-3 py-2 text-right">30 gün</th><th className="px-3 py-2">Eşleşme gerekçesi</th><th className="px-3 py-2" /></tr>
                </thead>
                <tbody className="divide-y">
                  {members.map((m) => {
                    const ls = linksOf(m.feedProductId);
                    const confirmed = ls.some((l) => l.status === "confirmed");
                    return (
                      <tr key={m.feedProductId} className={m.isBest ? "bg-emerald-50/60 dark:bg-emerald-950/30" : undefined}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="relative block size-10 shrink-0 overflow-hidden rounded border bg-white">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              {m.image ? <img src={m.image} alt="" className="absolute inset-0 h-full w-full object-contain p-0.5" loading="lazy" /> : null}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 font-medium">{m.supplierName}{m.isBest && <Badge className="bg-emerald-600 text-white">En uygun</Badge>}{m.mscId && <Badge variant="outline">Kartın kaynağı</Badge>}</div>
                              <div className="text-xs">{m.name}</div>
                              <div className="text-[11px] text-muted-foreground">{[m.sku && `SKU ${m.sku}`, m.gtin && `Barkod ${m.gtin}`, `güncellendi ${new Date(m.updatedAt).toLocaleDateString("tr-TR")}`].filter(Boolean).join(" · ")}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.price != null ? `${m.price.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ${m.currency ?? ""}` : "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{tl(m.priceConverted)}</td>
                        <td className="px-3 py-2 text-xs">{m.discounts.length ? (m.discountsEnabled ? m.discounts.map((d) => `%${d}`).join(" + ") : <span className="text-muted-foreground" title="Feed'de iskonto kapalı">yok sayıldı</span>) : "—"}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{tl(m.netCost)}</td>
                        <td className={`px-3 py-2 text-right tabular-nums ${(m.stock ?? 0) > 0 ? "text-emerald-600" : "text-destructive"}`}>{m.stock ?? 0}</td>
                        <td className="px-3 py-2 text-right"><TrendBadge t={trends[m.feedProductId]} /></td>
                        <td className="max-w-[300px] px-3 py-2 text-xs">
                          {ls.length === 0 ? <span className="text-muted-foreground">—</span> : ls.slice(0, 3).map((l, i) => (
                            <div key={i} className="truncate" title={[...l.reasons, l.aiReason].filter(Boolean).join(" · ")}>
                              <span className="font-medium">{METHOD[l.method] ?? l.method}</span> · {STATUS[l.status] ?? l.status}: {l.aiReason || l.reasons.join(", ")}
                            </div>
                          ))}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {!m.isBest && !confirmed && <Button variant="ghost" size="sm" disabled={busy === m.feedProductId} onClick={() => confirm(m)} title="Bu ürün en uygunla aynı — onayla"><Check className="size-4" /> Doğru</Button>}
                          <Button variant="ghost" size="sm" className="text-destructive" disabled={busy === m.feedProductId} onClick={() => remove(m)} title="Bu ürün bu grupta değil — eşleşmeyi reddet"><X className="size-4" /> Bu grupta değil</Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">Net maliyet = TL karşılığı × feed iskontoları (feed&apos;de iskonto açıksa), KDV hariç. Aykırı fiyatlar (diğerlerinin 5 katından fazla/5&apos;te birinden az) makasa katılmaz. Kararların bir sonraki analizde gruplara uygulanır.</p>
          </div>
        )}
      <ManualMatchModal open={!!muadilBase} baseId={muadilBase} onClose={() => setMuadilBase(null)} onChanged={() => { onChanged(); load(); }} />
    </Modal>
  );
}

function Stat({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: string; sub?: string; tone?: "good" | "warn" }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">{icon}{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${tone === "good" ? "text-emerald-700 dark:text-emerald-400" : tone === "warn" ? "text-amber-600" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
function Mini({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" }) {
  return <div className="rounded-md border p-2"><div className="text-xs text-muted-foreground">{label}</div><div className={`font-semibold tabular-nums ${tone === "good" ? "text-emerald-700 dark:text-emerald-400" : ""}`}>{value}</div>{sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}</div>;
}

/** Otomatik senkron (Manuel Ürünler'deki gibi buton + sağdan açılan panel): gece tam tarama (aç/kapa + saat) ve feed
 *  sonrası yeni/değişen ürünleri otomatik karşılaştırma. Kaydet ile uygulanır; "Şimdi tara" elle başlatır. */
function SyncSettings({ initial, lastRunAt, lastFullAt, running, onRun }: {
  initial: CompetitionSettings; lastRunAt: string | null; lastFullAt: string | null; running: boolean; onRun: (mode: "full" | "incremental") => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [saved, setSaved] = React.useState(initial);
  const [d, setD] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
  const on = saved.nightly || saved.autoIncremental;
  const save = async () => {
    setSaving(true);
    const r = await saveCompetitionSettingsAction(d);
    setSaving(false);
    if (!r.ok || !r.settings) { toast.error(r.error ?? "Kaydedilemedi."); return; }
    setSaved(r.settings); setD(r.settings); setOpen(false);
    toast.success("Senkron ayarı kaydedildi");
  };
  return (
    <>
      <Button type="button" variant="outline" onClick={() => { setD(saved); setOpen(true); }}>
        <Clock className="size-4" /> Otomatik Senkron
        {on && <span className="ml-1.5 inline-block size-2 rounded-full bg-emerald-500" title="Açık" />}
      </Button>
      <Offcanvas
        open={open}
        onClose={() => setOpen(false)}
        title="Otomatik Senkron"
        footer={
          <div className="flex items-center justify-between gap-2">
            <Button variant="outline" disabled={running} onClick={() => { onRun("full"); setOpen(false); }}>{running ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Şimdi Tara</Button>
            <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Rekabet analizi tedarikçi havuzunu kendiliğinden güncel tutar: her gece tüm havuz baştan taranır, feed güncellendikçe
            yeni eklenen ya da fiyatı/stoğu değişen ürünler hemen karşılaştırılır.
          </p>
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2"><Label>Her gece tam tarama</Label><InfoTip text="Tüm tedarikçi ürünleri baştan karşılaştırılır; feed'de kur veya iskonto değişikliği de yakalanır. Büyük katalogda 20–40 dk sürer." /></div>
              <div className="flex items-center gap-2"><Switch checked={d.nightly} onCheckedChange={(v) => setD({ ...d, nightly: v })} /><span className="text-sm text-muted-foreground">{d.nightly ? "Açık" : "Kapalı"}</span></div>
            </div>
            <div className="space-y-1.5">
              <Label>Tarama saati</Label>
              <select className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm" value={d.nightlyHour} disabled={!d.nightly} onChange={(e) => setD({ ...d, nightlyHour: Number(e.target.value) })}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hh(h)}{h >= 1 && h <= 6 ? " (önerilen)" : ""}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
            <div className="flex items-center gap-2"><Label>Yeni ve değişen ürünleri otomatik karşılaştır</Label><InfoTip text="Bir feed güncellenince yeni eklenen ya da fiyatı/stoğu değişen ürünler birkaç dakika içinde karşılaştırılır; geceyi beklemez." /></div>
            <div className="flex items-center gap-2"><Switch checked={d.autoIncremental} onCheckedChange={(v) => setD({ ...d, autoIncremental: v })} /><span className="text-sm text-muted-foreground">{d.autoIncremental ? "Açık" : "Kapalı"}</span></div>
          </div>
          <p className="text-xs text-muted-foreground">Son analiz: {ago(lastRunAt)} · Son tam tarama: {ago(lastFullAt)}</p>
        </div>
      </Offcanvas>
    </>
  );
}

/** Eşleşme çiftinin bir tarafı: tedarikçi + TAM ürün adı + SKU/barkod + net maliyet + stok. */
function PairSide({ m }: { m: CompetitionMemberDetail }) {
  return (
    <div className="flex min-w-0 gap-2 rounded-md bg-muted/30 p-2">
      <span className="relative block size-14 shrink-0 overflow-hidden rounded border bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {m.image ? <img src={m.image} alt="" className="absolute inset-0 h-full w-full object-contain p-0.5" loading="lazy" /> : null}
      </span>
      <div className="min-w-0 text-xs">
        <div className="font-semibold">{m.supplierName}</div>
        <div className="text-sm leading-snug">{m.name}</div>
        <div className="text-muted-foreground">{[m.sku && `SKU ${m.sku}`, m.gtin && `Barkod ${m.gtin}`].filter(Boolean).join(" · ") || "SKU/barkod yok"}</div>
        <div className="mt-0.5 tabular-nums"><strong>{tl(m.netCost)}</strong> <span className="text-muted-foreground">net · stok</span> <span className={(m.stock ?? 0) > 0 ? "text-emerald-600" : "text-destructive"}>{m.stock ?? 0}</span></div>
      </div>
    </div>
  );
}
