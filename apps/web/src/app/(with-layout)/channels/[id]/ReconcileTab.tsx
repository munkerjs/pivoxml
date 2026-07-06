"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import type { ReconcileSummary, ReconcileItemRow } from "@velocity/db";
import { FlaskConical, Play, Square, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { beginReconcileScan, scanReconcileBatch, finalizeReconcileScan, failReconcileScan, getReconcileStatus, fetchReconcileGrid, refreshReconcileFromPool } from "./reconcileActions";

const tl = (v: string | number | null | undefined) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }); };
const pct = (v: string | number | null) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : `%${n.toFixed(1)}`; };
type Filt = "all" | "matched" | "siteonly" | "lowmargin" | "loss" | "suspicious";

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return <div className="rounded-lg border bg-card px-4 py-3"><div className="text-xs text-muted-foreground">{label}</div><div className={`text-2xl font-bold tabular-nums ${tone ?? ""}`}>{value}</div></div>;
}

export function ReconcileTab({ channelId }: { channelId: string }) {
  const [sum, setSum] = React.useState<ReconcileSummary | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [fetched, setFetched] = React.useState(0);
  const [targetMargin, setTargetMargin] = React.useState(30);
  const [filt, setFilt] = React.useState<Filt>("all");
  const [reloadKey, setReloadKey] = React.useState(0);
  const cancelRef = React.useRef(false);

  React.useEffect(() => { getReconcileStatus(channelId).then((s) => { setSum(s); setFetched(s?.fetched ?? 0); }); }, [channelId]);

  const run = async () => {
    cancelRef.current = false;
    setScanning(true); setFetched(0); setSum(null);
    const b = await beginReconcileScan(channelId);
    if (!b.ok) { toast.error(b.error ?? "Başlatılamadı"); setScanning(false); return; }
    let page = 1;
    try {
      for (;;) {
        if (cancelRef.current) { await failReconcileScan(channelId, "Kullanıcı durdurdu"); toast.info("Tarama durduruldu"); break; }
        const r = await scanReconcileBatch(channelId, page, targetMargin);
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
    const r = await refreshReconcileFromPool(channelId, targetMargin);
    if (r.ok && r.summary) { setSum(r.summary); setReloadKey((k) => k + 1); toast.success("Havuzdan güncellendi — siteye istek atılmadı"); }
    else toast.error(r.error ?? "Güncellenemedi");
    setRefreshing(false);
  };

  const fetcher = React.useCallback((q: DataGridQuery) => fetchReconcileGrid(channelId, q, {
    onlyMatched: filt === "matched", onlySiteOnly: filt === "siteonly", onlyLoss: filt === "loss",
    onlyLowMargin: filt === "lowmargin", onlySuspicious: filt === "suspicious",
  }), [channelId, filt]);

  const columns = React.useMemo<ColumnDef<ReconcileItemRow, unknown>[]>(() => [
    { accessorKey: "wooName", header: "Woo Ürünü", cell: ({ row }) => <span className="block max-w-[240px] truncate">{row.original.wooName}</span> },
    { accessorKey: "feedName", header: "Havuz Ürünü", enableSorting: false, cell: ({ row }) => row.original.matched ? <span className="block max-w-[220px] truncate text-muted-foreground">{row.original.feedName ?? "—"}</span> : <Badge variant="outline">havuzda yok</Badge> },
    { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku || "—"}</span> },
    { accessorKey: "wooPrice", header: "Site Fiyatı", cell: ({ row }) => <span className="tabular-nums">{tl(row.original.wooPrice)}</span> },
    { accessorKey: "costTry", header: "Net Maliyet", cell: ({ row }) => <span className="tabular-nums" title={row.original.listTry ? `Liste: ${tl(row.original.listTry)}` : undefined}>{tl(row.original.costTry)}</span> },
    { id: "profit", accessorFn: (r) => (r.wooPrice != null && r.costTry != null ? Number(r.wooPrice) - Number(r.costTry) : null), header: "Kâr", cell: ({ row }) => {
      const p = row.original.wooPrice, c = row.original.costTry;
      if (p == null || c == null) return <span className="text-muted-foreground">—</span>;
      const k = Number(p) - Number(c);
      return <span className={`tabular-nums font-semibold ${k < 0 ? "text-destructive" : k === 0 ? "text-amber-600" : "text-emerald-600"}`}>{k > 0 ? "+" : ""}{tl(k)}</span>;
    } },
    { accessorKey: "marginPct", header: "Mevcut Marj", cell: ({ row }) => { const m = row.original.marginPct == null ? null : Number(row.original.marginPct); return <span className={`tabular-nums font-semibold ${m == null ? "text-muted-foreground" : m < 0 ? "text-destructive" : m < 10 ? "text-amber-600" : "text-emerald-600"}`}>{pct(row.original.marginPct)}</span>; } },
    { accessorKey: "proposedPrice", header: "Önerilen Fiyat", cell: ({ row }) => {
      const pp = row.original.proposedPrice; if (pp == null) return <span className="text-muted-foreground">—</span>;
      const site = row.original.wooPrice == null ? null : Number(row.original.wooPrice);
      const diff = site == null ? null : Number(pp) - site;
      return (
        <span className="tabular-nums" title={row.original.feedMarginPct != null ? `Bizim marj %${row.original.feedMarginPct} ile` : undefined}>
          <span className="font-medium">{tl(pp)}</span>
          {diff != null && Math.abs(diff) >= 0.01 && (
            <span className={`ml-1 text-xs ${diff > 0 ? "text-emerald-600" : "text-muted-foreground"}`}>{diff > 0 ? "+" : ""}{tl(diff)}</span>
          )}
        </span>
      );
    } },
    { accessorKey: "wooStock", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{row.original.wooStock ?? "—"}</span> },
  ], []);

  const filters = (["all", "matched", "siteonly", "lowmargin", "loss", "suspicious"] as Filt[]).map((k) => ({ k, label: { all: "Tümü", matched: "Eşleşen", siteonly: "Havuzda Yok", lowmargin: "Kârsız / Düşük", loss: "Zararına", suspicious: "⚠ Şüpheli" }[k] }));
  const showGrid = (sum?.status === "done" || (fetched > 0)) && !scanning || (scanning && fetched > 300);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
        <div className="flex items-start gap-3">
          <FlaskConical className="mt-0.5 size-5 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold text-amber-700 dark:text-amber-400">TEST MODU — Kuru Çalışma</div>
            <p className="text-sm text-muted-foreground">Woo&apos;dan <strong>yalnız okunur</strong>, havuzla SKU&apos;dan eşleştirilir, <strong>hiçbir veri değişmez</strong>. Tarayıcıda parça parça çalışır (worker gerekmez); sonuçlar geldikçe aşağıda birikir.</p>
          </div>
        </div>
        {scanning
          ? <Button variant="outline" onClick={() => { cancelRef.current = true; }}><Square className="size-4" /> Durdur</Button>
          : (
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Feed/tedarikçide varsayılan kâr marjı yoksa önerilen fiyat için kullanılır">
                Hedef marj
                <input type="number" min={0} max={999} value={targetMargin}
                  onChange={(e) => setTargetMargin(Math.max(0, Number(e.target.value) || 0))}
                  className="w-16 rounded-md border border-input bg-transparent px-2 py-1 text-right text-sm tabular-nums shadow-xs outline-none focus:ring-1 focus:ring-ring" />
                %
              </label>
              {sum?.status === "done" && (
                <Button variant="outline" onClick={refresh} disabled={refreshing} title="Son taramanın satırlarını havuzdaki güncel maliyet/marjlarla yeniden hesaplar — siteye istek atmaz">
                  <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} /> Havuzdan Güncelle
                </Button>
              )}
              <Button onClick={run} title="Siteden tüm ürünleri yeniden okur (Woo'ya istek atar)"><Play className="size-4" /> Siteyi Tara</Button>
            </div>
          )}
      </div>

      {scanning && (
        <div className="rounded-lg border bg-muted/30 p-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">Taranıyor… <span className="tabular-nums text-primary">{fetched.toLocaleString("tr-TR")}</span> ürün okundu + eşleştirildi</span>
            <span className="text-xs text-muted-foreground">Sekmeyi açık tutun</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary" /></div>
        </div>
      )}
      {sum?.status === "error" && !scanning && <p className="text-sm text-destructive">Son tarama hatası: {sum.error}</p>}

      {sum?.status === "done" && !scanning && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Toplam Woo Ürünü" value={(sum.total ?? 0).toLocaleString("tr-TR")} />
            <Stat label="Havuzda Eşleşen" value={(sum.matched ?? 0).toLocaleString("tr-TR")} tone="text-emerald-600" />
            <Stat label="Havuzda Yok" value={(sum.siteOnly ?? 0).toLocaleString("tr-TR")} tone="text-muted-foreground" />
            <Stat label="Kârlı (≥%5)" value={(sum.profitable ?? 0).toLocaleString("tr-TR")} tone="text-emerald-600" />
            <Stat label="Kârsız / Düşük (<%5)" value={(sum.breakeven ?? 0).toLocaleString("tr-TR")} tone={(sum.breakeven ?? 0) > 0 ? "text-amber-600" : ""} />
            <Stat label="Zararına (<0)" value={(sum.loss ?? 0).toLocaleString("tr-TR")} tone={(sum.loss ?? 0) > 0 ? "text-destructive" : ""} />
            <Stat label="⚠ Şüpheli Eşleşme" value={(sum.suspicious ?? 0).toLocaleString("tr-TR")} tone={(sum.suspicious ?? 0) > 0 ? "text-amber-600" : ""} />
            <Stat label="Ortalama Marj" value={pct(sum.avgMarginPct ?? null)} tone={(sum.avgMarginPct ?? 0) < 0 ? "text-destructive" : (sum.avgMarginPct ?? 0) < 10 ? "text-amber-600" : "text-emerald-600"} />
            <Stat label="Medyan Marj" value={pct(sum.medianMarginPct ?? null)} tone={(sum.medianMarginPct ?? 0) < 0 ? "text-destructive" : (sum.medianMarginPct ?? 0) < 10 ? "text-amber-600" : "text-emerald-600"} />
          </div>
          <p className="text-xs text-muted-foreground">Net maliyet = havuz liste × tedarikçi iskontoları (iskonto yoksa = liste = XML fiyatı). Kâr = site fiyatı − net maliyet. Önerilen fiyat = net maliyet × (1 + bizim marj%) — devralınca uygulanacak satış (KDV hariç). Ortalama marj şüpheli aşırı-değerler hariç hesaplanır (medyan daha temsili). <strong>Şüpheli</strong> = marj &gt;%{500} veya net maliyet ≈ ₺0 (muhtemelen hatalı SKU eşleşmesi). Son tarama saklanır — sekmeye her girişte yeniden taramanıza gerek yok; havuz değiştiyse <strong>Havuzdan Güncelle</strong> yeterli (siteye istek atmaz). Son hesap: {sum.finishedAt ? new Date(sum.finishedAt).toLocaleString("tr-TR") : "—"}.</p>
        </>
      )}

      {showGrid && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {filters.map((f) => <Button key={f.k} size="sm" variant={filt === f.k ? "secondary" : "ghost"} onClick={() => { setFilt(f.k); setReloadKey((k) => k + 1); }}>{f.label}</Button>)}
          </div>
          <DataGrid<ReconcileItemRow> columns={columns} fetcher={fetcher} getRowId={(r) => r.id} reloadKey={reloadKey} searchPlaceholder="Ürün adı / SKU ara…" />
        </>
      )}

      {!scanning && (!sum || sum.status === "idle") && <p className="text-sm text-muted-foreground">Henüz tarama yapılmadı. &quot;Taramayı Başlat&quot; ile sitedeki tüm ürünleri havuzla eşleştirip kârlılık tablosunu çıkarın.</p>}
    </div>
  );
}
