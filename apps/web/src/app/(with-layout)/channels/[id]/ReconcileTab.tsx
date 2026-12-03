"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import type { ReconcileSummary, ReconcileItemRow, AdoptStats, CatalogSets, CatalogNode, ProductCatalogKind } from "@velocity/db";
import { Play, Square, RefreshCw, Link2, Undo2, PackagePlus, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect, type SelectOption } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { beginReconcileScan, scanReconcileBatch, finalizeReconcileScan, failReconcileScan, getReconcileStatus, fetchReconcileGrid, refreshReconcileFromPool, adoptBatch, getAdoptInfo, undoAdopt, adoptSiteOnly } from "./reconcileActions";
import { fetchAllCatalog, addCatalog } from "../../msc/manual/catalogActions";
import { MatchResolveModal } from "./MatchResolveModal";
import { ReconcileAutoCard } from "./ReconcileAutoCard";

const tl = (v: string | number | null | undefined) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }); };
const pct = (v: string | number | null) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : `%${n.toFixed(1)}`; };
type Filt = "all" | "adoptable" | "matched" | "siteonly" | "needsreview" | "suspicious" | "lowmargin" | "loss" | "adopted";

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return <div className="rounded-lg border bg-card px-4 py-3"><div className="text-xs text-muted-foreground">{label}</div><div className={`text-2xl font-bold tabular-nums ${tone ?? ""}`}>{value}</div></div>;
}

/** Manuel'e Al sonucu: yeni açılan kart + aynı stok kodlu mevcut karta bağlanan. */
function manualMsg(created: number, linked: number): string {
  const parts = [`${created.toLocaleString("tr-TR")} ürün manuel alana taşındı`];
  if (linked) parts.push(`${linked.toLocaleString("tr-TR")} ürün aynı stok kodlu mevcut karta bağlandı`);
  return parts.join(", ");
}

export function ReconcileTab({ channelId }: { channelId: string }) {
  const [sum, setSum] = React.useState<ReconcileSummary | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [fetched, setFetched] = React.useState(0);
  const [filt, setFilt] = React.useState<Filt>("all");
  const [reloadKey, setReloadKey] = React.useState(0);
  const filterBarRef = React.useRef<HTMLDivElement>(null);
  // Üstteki sayılara tıklayınca ilgili kümeyi aşağıdaki gridde aç ve oraya kaydır.
  const showFilt = (f: Filt) => { setFilt(f); setReloadKey((k) => k + 1); filterBarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const cancelRef = React.useRef(false);
  const [adopt, setAdopt] = React.useState<AdoptStats | null>(null);
  const [adopting, setAdopting] = React.useState(false);
  const [adoptDone, setAdoptDone] = React.useState(0);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [confirm, setConfirm] = React.useState<null | "all" | "selected" | "undo">(null);
  const [zeroMargin, setZeroMargin] = React.useState(false);
  const [detail, setDetail] = React.useState<ReconcileItemRow | null>(null);
  const adoptCancelRef = React.useRef(false);
  const [resolveId, setResolveId] = React.useState<string | null>(null);
  // Havuzda olmayanları manuel alana taşıma (taksonomi seçimi ile)
  const [manualOpen, setManualOpen] = React.useState(false);
  const [manualBusy, setManualBusy] = React.useState(false);
  const [manualScope, setManualScope] = React.useState<"selected" | "all">("selected");
  const [manualDone, setManualDone] = React.useState(0);
  const [catalog, setCatalog] = React.useState<CatalogSets | null>(null);
  const [tax, setTax] = React.useState({ brand: "", category: "", unit: "", vat: "" });

  const loadAdopt = React.useCallback(() => { getAdoptInfo(channelId).then(setAdopt); }, [channelId]);
  React.useEffect(() => { getReconcileStatus(channelId).then((s) => { setSum(s); setFetched(s?.fetched ?? 0); }); loadAdopt(); }, [channelId, loadAdopt]);

  // Devralma partileri: siteye İSTEK ATMAZ (yalnız bizim DB). ids verilirse yalnız seçilenler.
  const runAdopt = async (ids?: string[]) => {
    setConfirm(null); adoptCancelRef.current = false;
    setAdopting(true); setAdoptDone(0);
    let total = 0;
    try {
      for (;;) {
        if (adoptCancelRef.current) { toast.info("Devralma durduruldu — yapılanlar geçerli"); break; }
        const r = await adoptBatch(channelId, ids, zeroMargin);
        if (!r.ok || !r.result) { toast.error(r.error ?? "Devralma hatası"); break; }
        total += r.result.processed;
        setAdoptDone(total);
        if (r.result.remaining <= 0 || r.result.processed === 0) { toast.success(`Devralma tamam — ${total.toLocaleString("tr-TR")} ürün bağlandı`); break; }
      }
    } catch (e) { toast.error("Hata: " + (e as Error).message); }
    setAdopting(false); setSelIds([]); setReloadKey((k) => k + 1); loadAdopt();
  };

  const runUndo = async () => {
    setConfirm(null); setAdopting(true);
    const r = await undoAdopt(channelId);
    if (r.ok) toast.success(`Geri alındı — ${r.removedPublications} bağ, ${r.removedMscs} ürün kartı kaldırıldı`);
    else toast.error(r.error ?? "Geri alınamadı");
    setAdopting(false); setReloadKey((k) => k + 1); loadAdopt();
  };

  const run = async () => {
    cancelRef.current = false;
    setScanning(true); setFetched(0); setSum(null);
    const b = await beginReconcileScan(channelId);
    if (!b.ok) { toast.error(b.error ?? "Başlatılamadı"); setScanning(false); return; }
    let page = 1;
    try {
      for (;;) {
        if (cancelRef.current) { await failReconcileScan(channelId, "Kullanıcı durdurdu"); toast.info("Tarama durduruldu"); break; }
        const r = await scanReconcileBatch(channelId, page);
        if (!r.ok) { await failReconcileScan(channelId, r.error ?? "hata"); toast.error(r.error ?? "Tarama hatası"); break; }
        setFetched(r.fetched);
        if (r.nextPage == null) { const s = await finalizeReconcileScan(channelId); setSum(s); setReloadKey((k) => k + 1); toast.success(`Tarama bitti — ${r.fetched.toLocaleString("tr-TR")} ürün`); break; }
        page = r.nextPage;
      }
    } catch (e) { await failReconcileScan(channelId, (e as Error).message); toast.error("Hata: " + (e as Error).message); }
    setScanning(false);
  };

  // Son taramayı SİTEYE DOKUNMADAN havuzdan yeniden hesapla (Woo isteği yok — site yorulmaz).
  const refresh = async () => {
    setRefreshing(true);
    const r = await refreshReconcileFromPool(channelId);
    if (r.ok && r.summary) { setSum(r.summary); setReloadKey((k) => k + 1); toast.success("Havuzdan güncellendi"); }
    else toast.error(r.error ?? "Güncellenemedi");
    setRefreshing(false);
  };

  // Havuzda olmayanları manuel MSC'ye taşı (taksonomi seçimi ile). Fiyat/stok siteden korunur.
  // scope="selected" → seçili satırlar; "all" → TÜM site-only (parti parti, tab bazında hepsi).
  const openManual = (scope: "selected" | "all") => { setManualScope(scope); setManualDone(0); setManualOpen(true); fetchAllCatalog().then(setCatalog).catch(() => {}); };
  const runManual = async () => {
    setManualBusy(true); setManualDone(0);
    try {
      if (manualScope === "all") {
        let total = 0, linkedTotal = 0;
        for (;;) {
          const r = await adoptSiteOnly(channelId, { all: true }, tax);
          if (!r.ok) { toast.error(r.error ?? "Taşınamadı"); break; }
          total += r.created ?? 0; linkedTotal += r.linked ?? 0; setManualDone(total + linkedTotal);
          if ((r.created ?? 0) + (r.linked ?? 0) === 0 || (r.remaining ?? 0) <= 0) { toast.success(manualMsg(total, linkedTotal)); break; }
        }
      } else {
        const r = await adoptSiteOnly(channelId, { ids: selIds }, tax);
        if (r.ok) toast.success(manualMsg(r.created ?? 0, r.linked ?? 0));
        else { toast.error(r.error ?? "Taşınamadı"); setManualBusy(false); return; }
      }
    } catch (e) { toast.error("Hata: " + (e as Error).message); }
    setManualBusy(false); setManualOpen(false); setSelIds([]); setReloadKey((k) => k + 1); loadAdopt(); getReconcileStatus(channelId).then(setSum);
  };

  const fetcher = React.useCallback((q: DataGridQuery) => fetchReconcileGrid(channelId, q, {
    onlyMatched: filt === "matched", onlySiteOnly: filt === "siteonly", onlyAdopted: filt === "adopted",
    onlyLowMargin: filt === "lowmargin", onlyLoss: filt === "loss",
    onlyNeedsReview: filt === "needsreview", onlySuspicious: filt === "suspicious", onlyAdoptable: filt === "adoptable",
  }), [channelId, filt]);

  const columns = React.useMemo<ColumnDef<ReconcileItemRow, unknown>[]>(() => [
    { accessorKey: "wooName", header: "Site Ürünü", cell: ({ row }) => <button type="button" onClick={(e) => { e.stopPropagation(); setDetail(row.original); }} className="block max-w-[240px] truncate text-left hover:text-primary hover:underline" title="Detay özeti">{row.original.wooName}</button> },
    { accessorKey: "feedName", header: "Havuz Ürünü", enableSorting: false, cell: ({ row }) => row.original.matched ? <span className="block max-w-[220px] truncate text-muted-foreground">{row.original.feedName ?? "—"}</span> : row.original.adoptedMscId ? <Badge variant="secondary" title="Havuzda yok ama bu site ürünü zaten bir ürün kartına bağlı">kartı var</Badge> : <Badge variant="outline">havuzda yok</Badge> },
    { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku || "—"}</span> },
    { accessorKey: "wooPrice", header: "Site Fiyatı", cell: ({ row }) => <span className="tabular-nums">{tl(row.original.wooPrice)}</span> },
    { accessorKey: "costTry", header: "Net Maliyet", cell: ({ row }) => <span className="tabular-nums" title={row.original.adoptedMscId ? "Ürün kartının kendi net maliyeti" : row.original.listTry ? `Liste: ${tl(row.original.listTry)}` : undefined}>{tl(row.original.costTry)}</span> },
    // Net kâr = net maliyet × marj% (marj KDV-düzeltilmiş; KDV kâra dahil edilmez).
    { id: "profit", accessorFn: (r) => (r.costTry != null && r.marginPct != null ? Number(r.costTry) * Number(r.marginPct) / 100 : null), header: "Elde Edilen Kâr", cell: ({ row }) => {
      const c = row.original.costTry, m = row.original.marginPct;
      if (c == null || m == null) return <span className="text-muted-foreground">—</span>;
      const k = Number(c) * Number(m) / 100;
      return <span className={`tabular-nums font-semibold ${k < 0 ? "text-destructive" : k === 0 ? "text-amber-600" : "text-emerald-600"}`}>{k > 0 ? "+" : ""}{tl(k)}</span>;
    } },
    { accessorKey: "marginPct", header: "Marj", cell: ({ row }) => { const m = row.original.marginPct == null ? null : Number(row.original.marginPct); return <span className={`tabular-nums font-semibold ${m == null ? "text-muted-foreground" : m < 0 ? "text-destructive" : m < 10 ? "text-amber-600" : "text-emerald-600"}`} title={row.original.adoptedMscId ? "Ürün kartının kendi maliyetine göre mevcut marj" : "Havuzdaki en ucuz tedarikçiye göre projeksiyon marjı"}>{pct(row.original.marginPct)}</span>; } },
    { accessorKey: "wooStock", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{row.original.wooStock ?? "—"}</span> },
    { id: "resolve", header: "Eşleşme", enableSorting: false, cell: ({ row }) => {
      const r = row.original;
      if (!r.matched) return <span className="text-muted-foreground">—</span>;
      return (
        <div className="flex items-center gap-1.5">
          {r.matchStatus === "rejected" ? <Badge variant="destructive">Yok sayıldı</Badge>
            : r.matchStatus === "confirmed" ? <Badge variant="success">Onaylı</Badge> : null}
          <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setResolveId(r.id)}>İncele</Button>
        </div>
      );
    } },
    { id: "adopted", header: "Devralma", enableSorting: false, cell: ({ row }) => row.original.adoptedMscId
      ? <Link href={`/msc/${row.original.adoptedMscId}`} className="inline-flex"><Badge variant="success" className="gap-1"><Link2 className="size-3" /> Devralındı</Badge></Link>
      : <span className="text-xs text-muted-foreground">—</span> },
  ], []);

  const filters = (["all", "adoptable", "matched", "siteonly", "needsreview", "suspicious", "lowmargin", "loss", "adopted"] as Filt[]).map((k) => ({ k, label: { all: "Tümü", adoptable: "Devralınabilir", matched: "Eşleşen", siteonly: "Havuzda Yok", needsreview: "İnceleme Gerekli", suspicious: "Şüpheli", lowmargin: "Kârsız / Düşük", loss: "Zararına", adopted: "Devralınan" }[k] }));
  const brandOpts: SelectOption[] = (catalog?.brands ?? []).map((i) => ({ value: i.value, label: i.value }));
  const unitOpts: SelectOption[] = (catalog?.units ?? []).map((i) => ({ value: i.value, label: i.value }));
  const vatOpts: SelectOption[] = (catalog?.vats ?? []).map((i) => ({ value: i.value, label: `%${i.value}` }));
  const categoryOpts: SelectOption[] = (catalog?.categoryOptions ?? []).map((o) => ({ value: o.value, label: o.label }));
  const showGrid = (sum?.status === "done" || (fetched > 0)) && !scanning || (scanning && fetched > 300);

  return (
    <div className="space-y-4">
      <ReconcileAutoCard channelId={channelId} />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div>
          <div className="font-semibold">Mağaza Devralma</div>
          <p className="text-sm text-muted-foreground">Sitedeki ürünleri havuzla eşleştirip tek tıkla devralın. Tarama yalnız okur — siteye hiçbir şey yazılmaz.</p>
        </div>
        {scanning
          ? <Button variant="outline" onClick={() => { cancelRef.current = true; }}><Square className="size-4" /> Durdur</Button>
          : (
            <div className="flex items-center gap-2">
              {sum?.status === "done" && (
                <Button variant="outline" onClick={refresh} disabled={refreshing} title="Satırları havuzdaki güncel maliyet/marjlarla yeniden hesaplar — siteye istek atmaz">
                  <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} /> Havuzdan Güncelle
                </Button>
              )}
              <Button onClick={run}><Play className="size-4" /> Siteyi Tara</Button>
            </div>
          )}
      </div>

      {scanning && (
        <div className="rounded-lg border bg-muted/30 p-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">Taranıyor… <span className="tabular-nums text-primary">{fetched.toLocaleString("tr-TR")}</span> ürün</span>
            <span className="text-xs text-muted-foreground">Sekmeyi açık tutun</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary" /></div>
        </div>
      )}
      {sum?.status === "error" && !scanning && <p className="text-sm text-destructive">Son tarama hatası: {sum.error}</p>}

      {sum?.status === "done" && !scanning && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Toplam Site Ürünü" value={(sum.total ?? 0).toLocaleString("tr-TR")} />
            <Stat label="Havuzda Eşleşen" value={(sum.matched ?? 0).toLocaleString("tr-TR")} tone="text-emerald-600" />
            <Stat label="Havuzda Yok" value={(sum.siteOnly ?? 0).toLocaleString("tr-TR")} tone="text-muted-foreground" />
            <Stat label="Ortalama Marj" value={pct(sum.avgMarginPct ?? null)} tone={(sum.avgMarginPct ?? 0) < 0 ? "text-destructive" : (sum.avgMarginPct ?? 0) < 10 ? "text-amber-600" : "text-emerald-600"} />
          </div>
          <p className="text-xs text-muted-foreground">Son tarama: {sum.finishedAt ? new Date(sum.finishedAt).toLocaleString("tr-TR") : "—"}. Havuz değiştiyse &quot;Havuzdan Güncelle&quot; yeterli (siteye istek atmaz).</p>
        </>
      )}

      {sum?.status === "done" && !scanning && (
        <div className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-semibold"><Link2 className="size-4 text-primary" /> Devralma</div>
              <p className="mt-1 text-sm text-muted-foreground">Eşleşen ürünleri mevcut fiyatıyla ürün kartına bağlar. Siteye yazmaz; istediğin an geri alabilirsin.</p>
              {adopt && (
                <>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
                    <span>Devralındı: <strong className="text-emerald-600">{adopt.adopted.toLocaleString("tr-TR")}</strong></span>
                    <button type="button" className="hover:underline" title="Devralınabilir ürünleri aşağıda listele" onClick={() => showFilt("adoptable")}>Devralınabilir: <strong>{adopt.candidates.toLocaleString("tr-TR")}</strong></button>
                    {adopt.needsReview > 0 && <button type="button" className="text-amber-600 hover:underline" title="Düşük isim benzerliği veya birden çok tedarikçi — otomatik devralınmaz. Tıkla, aşağıda listelensin; seçip 'Seçilenleri Devral' ile alabilirsin." onClick={() => showFilt("needsreview")}>İnceleme gerekli: <strong>{adopt.needsReview.toLocaleString("tr-TR")}</strong></button>}
                    {adopt.suspiciousExcluded > 0 && <button type="button" className="text-destructive hover:underline" title="Şüpheli marj (>%500) veya maliyet ≈ 0 — otomatik devralınmaz. Tıkla, aşağıda listelensin." onClick={() => showFilt("suspicious")}>Şüpheli: <strong>{adopt.suspiciousExcluded.toLocaleString("tr-TR")}</strong></button>}
                    {adopt.rejected > 0 && <span className="text-muted-foreground">Reddedilen: <strong>{adopt.rejected.toLocaleString("tr-TR")}</strong></span>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">&quot;Devralınabilir&quot; yalnız güvenli otomatik eşleşmeleri sayar. Riskli eşleşmeler (inceleme/şüpheli) elle seçilip devralınır. Havuzda karşılığı olmayan ürünler ise aşağıdaki <strong>Havuzda Yok</strong> filtresinden &quot;Manuel&apos;e Al&quot; ile alınır.</p>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {adopting ? (
                <Button variant="outline" onClick={() => { adoptCancelRef.current = true; }}><Square className="size-4" /> Durdur</Button>
              ) : (
                <>
                  <label className="mr-1 flex items-center gap-1.5 text-xs text-muted-foreground" title="Marka/fiyat kurallarını marj kaynağı yap: taban = ham XML maliyeti; site fiyatı gömülmez.">
                    <input type="checkbox" checked={zeroMargin} onChange={(e) => setZeroMargin(e.target.checked)} className="size-3.5" />
                    Kâr marjını sıfırla
                  </label>
                  {selIds.length > 0 && <Button variant="outline" onClick={() => setConfirm("selected")}><Link2 className="size-4" /> Seçilenleri Devral ({selIds.length})</Button>}
                  <Button onClick={() => setConfirm("all")} disabled={!adopt || adopt.candidates === 0}><Link2 className="size-4" /> Tümünü Devral</Button>
                  {(adopt?.adopted ?? 0) > 0 && <Button variant="ghost" className="text-destructive" onClick={() => setConfirm("undo")}><Undo2 className="size-4" /> Geri Al</Button>}
                </>
              )}
            </div>
          </div>
          {adopting && (
            <div className="mt-3 rounded-lg border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Devralınıyor… <span className="tabular-nums text-primary">{adoptDone.toLocaleString("tr-TR")}</span> ürün</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary" /></div>
            </div>
          )}
        </div>
      )}

      {showGrid && (
        <>
          <div ref={filterBarRef} className="flex flex-wrap items-center gap-1.5 scroll-mt-4">
            {filters.map((f) => <Button key={f.k} size="sm" variant={filt === f.k ? "secondary" : "ghost"} onClick={() => { setFilt(f.k); setReloadKey((k) => k + 1); }}>{f.label}</Button>)}
          </div>
          {filt === "siteonly" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
              <p className="text-xs text-muted-foreground">Havuzda karşılığı olmayan ve hiçbir ürün kartına bağlı olmayan <strong>{(sum?.siteOnly ?? 0).toLocaleString("tr-TR")}</strong> ürün. Satır seçip <strong>Manuel&apos;e Al</strong> ya da hepsini birden taşıyın — feed&apos;siz ürün kartına çevrilir, fiyat/stok siteden korunur.</p>
              {(sum?.siteOnly ?? 0) > 0 && <Button size="sm" variant="outline" onClick={() => openManual("all")}><PackagePlus className="size-4" /> Tümünü Manuel&apos;e Al ({(sum?.siteOnly ?? 0).toLocaleString("tr-TR")})</Button>}
            </div>
          )}
          {/* Seçim yapınca eylem çubuğu grid'in hemen üstünde belirir. */}
          {sum?.status === "done" && selIds.length > 0 && !adopting && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
              <span className="text-sm font-medium"><span className="tabular-nums text-primary">{selIds.length.toLocaleString("tr-TR")}</span> ürün seçildi</span>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => { setSelIds([]); setReloadKey((k) => k + 1); }}>Seçimi Temizle</Button>
                {filt === "siteonly"
                  ? <Button size="sm" onClick={() => openManual("selected")}><PackagePlus className="size-4" /> Manuel&apos;e Al ({selIds.length})</Button>
                  : <Button size="sm" onClick={() => setConfirm("selected")}><Link2 className="size-4" /> Seçilenleri Devral ({selIds.length})</Button>}
              </div>
            </div>
          )}
          <DataGrid<ReconcileItemRow> columns={columns} fetcher={fetcher} getRowId={(r) => r.id} reloadKey={reloadKey} searchPlaceholder="Ürün adı / SKU ara…"
            enableSelection onSelectionChange={setSelIds} />
        </>
      )}

      <Modal open={confirm === "all" || confirm === "selected"} onClose={() => setConfirm(null)} title="Devralmayı Onayla">
        <div className="space-y-3">
          <p className="text-sm">
            {confirm === "selected"
              ? <><strong>{selIds.length.toLocaleString("tr-TR")}</strong> seçili ürün devralınacak.</>
              : <><strong>{(adopt?.candidates ?? 0).toLocaleString("tr-TR")}</strong> eşleşen ürün devralınacak.</>}
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Siteye <strong>hiçbir veri yazılmaz</strong> — yalnız ürün kartı + bağ kurulur.</li>
            <li>Fiyat <strong>mevcut haliyle korunur</strong>; stok ve içerik bundan sonra sizin sisteminizden yönetilir.</li>
            <li>İstediğin an <strong>Geri Al</strong> ile geri sarılır.</li>
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(null)}>Vazgeç</Button>
            <Button onClick={() => runAdopt(confirm === "selected" ? selIds : undefined)}><Link2 className="size-4" /> Devral</Button>
          </div>
        </div>
      </Modal>

      <Modal open={confirm === "undo"} onClose={() => setConfirm(null)} title="Devralmayı Geri Al">
        <div className="space-y-3">
          <p className="text-sm">Bu kanaldaki <strong>{(adopt?.adopted ?? 0).toLocaleString("tr-TR")}</strong> devralma bağı silinecek; devralmada oluşturulan (başka yayını olmayan) ürün kartları kaldırılacak. Siteye dokunulmaz.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(null)}>Vazgeç</Button>
            <Button variant="destructive" onClick={runUndo}><Undo2 className="size-4" /> Geri Al</Button>
          </div>
        </div>
      </Modal>

      {!scanning && (!sum || sum.status === "idle") && <p className="text-sm text-muted-foreground">Henüz tarama yapılmadı. &quot;Siteyi Tara&quot; ile sitedeki ürünleri havuzla eşleştirin.</p>}

      <Modal open={manualOpen} onClose={() => !manualBusy && setManualOpen(false)} title={`Manuel'e Al (${(manualScope === "all" ? (sum?.siteOnly ?? 0) : selIds.length).toLocaleString("tr-TR")} ürün)`} className="max-w-lg">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{manualScope === "all" ? <>Havuzda olmayan <strong>tüm {(sum?.siteOnly ?? 0).toLocaleString("tr-TR")}</strong></> : <>Seçili <strong>{selIds.length.toLocaleString("tr-TR")}</strong></>} ürün manuel (feed&apos;siz) ürün kartına çevrilip mevcut site ürününe bağlanır. <strong>Fiyat ve stok siteden korunur</strong>; açıklama/görsel/SEO siteden çekilir. Marka/Kategori/Birim/KDV bizim kataloğumuzdan seçilir (boş bırakılabilir; hepsine uygulanır).</p>
          {manualBusy && manualScope === "all" && (
            <div className="rounded-lg border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-sm"><span className="font-medium">Taşınıyor… <span className="tabular-nums text-primary">{manualDone.toLocaleString("tr-TR")}</span> ürün</span></div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary" /></div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <CatalogField label="Marka" kind="brand" value={tax.brand} onChange={(v) => setTax((s) => ({ ...s, brand: v }))} options={brandOpts} onCatalogRefreshed={setCatalog} />
            <CatalogField label="Kategori" kind="category" value={tax.category} onChange={(v) => setTax((s) => ({ ...s, category: v }))} options={categoryOpts} categoryNodes={catalog?.categories ?? []} onCatalogRefreshed={setCatalog} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <CatalogField label="Birim" kind="unit" value={tax.unit} onChange={(v) => setTax((s) => ({ ...s, unit: v }))} options={unitOpts} onCatalogRefreshed={setCatalog} />
            <CatalogField label="KDV" kind="vat" value={tax.vat} onChange={(v) => setTax((s) => ({ ...s, vat: v }))} options={vatOpts} onCatalogRefreshed={setCatalog} />
          </div>
          <p className="text-xs text-muted-foreground">Listeler <Link href="/msc/manual" className="text-primary hover:underline">Manuel Ürünler</Link> sayfasındaki katalog sekmelerinden yönetilir.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setManualOpen(false)} disabled={manualBusy}>Vazgeç</Button>
            <Button onClick={runManual} disabled={manualBusy}>{manualBusy ? <Loader2 className="size-4 animate-spin" /> : <PackagePlus className="size-4" />} Manuel&apos;e Al</Button>
          </div>
        </div>
      </Modal>

      <MatchResolveModal itemId={resolveId} onClose={() => setResolveId(null)} onResolved={() => { setReloadKey((k) => k + 1); loadAdopt(); getReconcileStatus(channelId).then(setSum); }} />

      <Modal open={detail !== null} onClose={() => setDetail(null)} title="Ürün Detay Özeti" className="max-w-lg">
        {detail && (() => {
          const d = detail;
          // Net kâr = net maliyet × marj% (marj KDV-düzeltilmiş; site fiyatı KDV dahilse KDV kâra sayılmaz).
          const profit = d.costTry != null && d.marginPct != null ? Number(d.costTry) * Number(d.marginPct) / 100 : null;
          const Row = ({ k, v, tone }: { k: string; v: React.ReactNode; tone?: string }) => (
            <div className="flex items-center justify-between gap-3 border-b py-1.5 last:border-0"><span className="text-xs text-muted-foreground">{k}</span><span className={`text-sm font-medium tabular-nums ${tone ?? ""}`}>{v}</span></div>
          );
          return (
            <div className="space-y-3">
              <div className="rounded-md bg-muted/40 p-2.5">
                <div className="text-sm font-semibold">{d.wooName}</div>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground"><span className="font-mono">{d.sku || "SKU yok"}</span> · Site ürün #{d.wooId}</div>
              </div>
              <div>
                <Row k="Havuz Eşleşmesi" v={d.matched ? (d.feedName ?? "—") : <Badge variant="outline">havuzda yok</Badge>} />
                {d.matched && <Row k="Tedarikçi Sayısı" v={d.supplierCount} />}
                {d.matched && d.nameSim != null && <Row k="Ad Benzerliği" v={pct(Number(d.nameSim) * 100)} />}
                <Row k="Site Fiyatı" v={tl(d.wooPrice)} />
                <Row k="Net Maliyet" v={tl(d.costTry)} tone={d.costTry == null ? "text-muted-foreground" : ""} />
                {d.listTry != null && <Row k="Liste (ham)" v={tl(d.listTry)} />}
                <Row k="Elde Edilen Kâr" v={profit == null ? "—" : tl(profit)} tone={profit == null ? "text-muted-foreground" : profit < 0 ? "text-destructive" : "text-emerald-600"} />
                <Row k="Marj" v={pct(d.marginPct)} tone={d.marginPct == null ? "text-muted-foreground" : Number(d.marginPct) < 0 ? "text-destructive" : Number(d.marginPct) < 10 ? "text-amber-600" : "text-emerald-600"} />
                {d.proposedPrice != null && <Row k="Önerilen Fiyat" v={tl(d.proposedPrice)} />}
                <Row k="Stok" v={d.wooStock ?? "—"} />
                <Row k="Durum" v={d.adoptedMscId ? <Link href={`/msc/${d.adoptedMscId}`} className="text-primary hover:underline">Devralındı → kart</Link> : <Badge variant="secondary">devralınmadı</Badge>} />
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}

/** Kategori düğümlerini "Ana > Alt" yolu + id değeriyle SearchSelect seçeneğine çevirir (ebeveyn seçimi için). */
function categoryPathOptions(nodes: CatalogNode[]): SelectOption[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const path = (n: CatalogNode): string => {
    const parts: string[] = [n.value];
    let p = n.parentId ? byId.get(n.parentId) : undefined;
    let guard = 0;
    while (p && guard++ < 20) { parts.unshift(p.value); p = p.parentId ? byId.get(p.parentId) : undefined; }
    return parts.join(" > ");
  };
  return nodes.map((n) => ({ value: n.id, label: path(n) })).sort((a, b) => a.label.localeCompare(b.label, "tr"));
}

/** Katalog alanı: mevcuttan seç VEYA "+ Yeni" ile hızlıca ekle (dedup arka planda; kategoride ebeveyn seçilir). */
function CatalogField({ label, kind, value, onChange, options, categoryNodes, onCatalogRefreshed }: {
  label: string; kind: ProductCatalogKind; value: string; onChange: (v: string) => void;
  options: SelectOption[]; categoryNodes?: CatalogNode[]; onCatalogRefreshed: (c: CatalogSets) => void;
}) {
  const [adding, setAdding] = React.useState(false);
  const [text, setText] = React.useState("");
  const [parent, setParent] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const isCat = kind === "category";
  const parentOpts = isCat ? categoryPathOptions(categoryNodes ?? []) : [];
  const submit = async () => {
    const v = text.trim(); if (!v || busy) return;
    setBusy(true);
    const r = await addCatalog(kind, v, isCat ? (parent || null) : null);
    setBusy(false);
    if (!r.ok || !r.item) { toast.error(r.error ?? "Eklenemedi"); return; }
    try { onCatalogRefreshed(await fetchAllCatalog()); } catch { /* liste yenilenemese de değer seçilir */ }
    onChange(r.item.value);
    toast.success(`Eklendi: ${r.item.value}`);
    setText(""); setAdding(false);
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setAdding((a) => !a)}>{adding ? "Kapat" : "+ Yeni"}</button>
      </div>
      <SearchSelect value={value} onChange={onChange} options={options} allLabel="— Seçiniz —" placeholder={label} />
      {adding && (
        <div className="space-y-1.5 rounded-md border bg-muted/40 p-2">
          {isCat && <SearchSelect value={parent} onChange={setParent} options={parentOpts} allLabel="Kök (üst kategori yok)" placeholder="Hangi kategorinin altına?" />}
          <div className="flex gap-1.5">
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === "vat" ? "Örn. 20" : `Yeni ${label.toLowerCase()}`} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} autoFocus />
            <Button type="button" size="sm" onClick={submit} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle</Button>
          </div>
        </div>
      )}
    </div>
  );
}
