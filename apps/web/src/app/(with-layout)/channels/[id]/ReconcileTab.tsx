"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import type { ReconcileSummary, ReconcileItemRow, AdoptStats } from "@velocity/db";
import { FlaskConical, Play, Square, RefreshCw, Link2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { beginReconcileScan, scanReconcileBatch, finalizeReconcileScan, failReconcileScan, getReconcileStatus, fetchReconcileGrid, refreshReconcileFromPool, adoptBatch, getAdoptInfo, undoAdopt } from "./reconcileActions";
import { SyncPhase3 } from "./SyncPhase3";
import { MatchResolveModal } from "./MatchResolveModal";

const tl = (v: string | number | null | undefined) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }); };
const pct = (v: string | number | null) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : `%${n.toFixed(1)}`; };
type Filt = "all" | "matched" | "siteonly" | "lowmargin" | "loss" | "suspicious" | "adopted" | "namemismatch" | "multisource" | "rejected";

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
  // Devralma (Faz 2)
  const [adopt, setAdopt] = React.useState<AdoptStats | null>(null);
  const [adopting, setAdopting] = React.useState(false);
  const [adoptDone, setAdoptDone] = React.useState(0);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [confirm, setConfirm] = React.useState<null | "all" | "selected" | "undo">(null);
  const adoptCancelRef = React.useRef(false);
  const [resolveId, setResolveId] = React.useState<string | null>(null);

  const loadAdopt = React.useCallback(() => { getAdoptInfo(channelId).then(setAdopt); }, [channelId]);
  React.useEffect(() => { getReconcileStatus(channelId).then((s) => { setSum(s); setFetched(s?.fetched ?? 0); }); loadAdopt(); }, [channelId, loadAdopt]);

  // Devralma partileri: siteye İSTEK ATMAZ (yalnız bizim DB). ids verilirse yalnız seçilenler.
  const runAdopt = async (ids?: string[]) => {
    setConfirm(null); adoptCancelRef.current = false;
    setAdopting(true); setAdoptDone(0);
    let total = 0;
    try {
      for (;;) {
        if (adoptCancelRef.current) { toast.info("Devralma durduruldu — yapılanlar geçerli, kalanlar bekliyor"); break; }
        const r = await adoptBatch(channelId, ids);
        if (!r.ok || !r.result) { toast.error(r.error ?? "Devralma hatası"); break; }
        total += r.result.processed;
        setAdoptDone(total);
        if (r.result.remaining <= 0 || r.result.processed === 0) {
          toast.success(`Devralma tamam — ${total.toLocaleString("tr-TR")} ürün bağlandı (siteye istek atılmadı)`);
          break;
        }
      }
    } catch (e) { toast.error("Hata: " + (e as Error).message); }
    setAdopting(false); setSelIds([]); setReloadKey((k) => k + 1); loadAdopt();
  };

  const runUndo = async () => {
    setConfirm(null); setAdopting(true);
    const r = await undoAdopt(channelId);
    if (r.ok) toast.success(`Geri alındı — ${r.removedPublications} yayın bağı, ${r.removedMscs} MSC kaldırıldı`);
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
    onlyLowMargin: filt === "lowmargin", onlySuspicious: filt === "suspicious", onlyAdopted: filt === "adopted",
    onlyNameMismatch: filt === "namemismatch", onlyMultiSource: filt === "multisource", onlyRejected: filt === "rejected",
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
    { id: "resolve", header: "Eşleşme", enableSorting: false, cell: ({ row }) => {
      const r = row.original;
      if (!r.matched) return <span className="text-muted-foreground">—</span>;
      const sim = r.nameSim == null ? null : Number(r.nameSim);
      return (
        <div className="flex items-center gap-1.5">
          {r.matchStatus === "rejected" ? <Badge variant="destructive">Yok sayıldı</Badge>
            : r.matchStatus === "confirmed" ? <Badge variant="success">Onaylı</Badge>
            : sim != null && sim < 0.30 ? <Badge variant="outline" className="text-amber-600" title={`İsim benzerliği %${Math.round(sim * 100)} — muhtemel yanlış eşleşme`}>⚠ İsim %{Math.round(sim * 100)}</Badge>
            : r.supplierCount > 1 ? <Badge variant="outline" title="Bu SKU birden çok havuz ürününe denk geliyor">Çoklu ({r.supplierCount})</Badge>
            : null}
          <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setResolveId(r.id)}>İncele</Button>
        </div>
      );
    } },
    { id: "adopted", header: "Devralma", enableSorting: false, cell: ({ row }) => row.original.adoptedMscId
      ? <Link href={`/msc/${row.original.adoptedMscId}`} className="inline-flex"><Badge variant="success" className="gap-1"><Link2 className="size-3" /> Devralındı</Badge></Link>
      : <span className="text-xs text-muted-foreground">—</span> },
  ], []);

  const filters = (["all", "matched", "siteonly", "lowmargin", "loss", "suspicious", "namemismatch", "multisource", "rejected", "adopted"] as Filt[]).map((k) => ({ k, label: { all: "Tümü", matched: "Eşleşen", siteonly: "Havuzda Yok", lowmargin: "Kârsız / Düşük", loss: "Zararına", suspicious: "⚠ Şüpheli", namemismatch: "⚠ İsim Uyuşmuyor", multisource: "Çoklu Kaynak", rejected: "Yok Sayılan", adopted: "Devralınan" }[k] }));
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
            <Stat label="⚠ İsim Uyuşmuyor" value={(sum.nameMismatch ?? 0).toLocaleString("tr-TR")} tone={(sum.nameMismatch ?? 0) > 0 ? "text-destructive" : ""} />
            <Stat label="Çoklu Kaynak (SKU)" value={(sum.multiSource ?? 0).toLocaleString("tr-TR")} tone={(sum.multiSource ?? 0) > 0 ? "text-amber-600" : ""} />
            <Stat label="Ortalama Marj" value={pct(sum.avgMarginPct ?? null)} tone={(sum.avgMarginPct ?? 0) < 0 ? "text-destructive" : (sum.avgMarginPct ?? 0) < 10 ? "text-amber-600" : "text-emerald-600"} />
            <Stat label="Medyan Marj" value={pct(sum.medianMarginPct ?? null)} tone={(sum.medianMarginPct ?? 0) < 0 ? "text-destructive" : (sum.medianMarginPct ?? 0) < 10 ? "text-amber-600" : "text-emerald-600"} />
          </div>
          <p className="text-xs text-muted-foreground">Net maliyet = havuz liste × tedarikçi iskontoları (iskonto yoksa = liste = XML fiyatı). Kâr = site fiyatı − net maliyet. Önerilen fiyat = net maliyet × (1 + bizim marj%) — devralınca uygulanacak satış (KDV hariç). Ortalama marj şüpheli aşırı-değerler hariç hesaplanır (medyan daha temsili). <strong>Şüpheli</strong> = marj &gt;%{500} veya net maliyet ≈ ₺0 (muhtemelen hatalı SKU eşleşmesi). Son tarama saklanır — sekmeye her girişte yeniden taramanıza gerek yok; havuz değiştiyse <strong>Havuzdan Güncelle</strong> yeterli (siteye istek atmaz). Son hesap: {sum.finishedAt ? new Date(sum.finishedAt).toLocaleString("tr-TR") : "—"}.</p>
        </>
      )}

      {sum?.status === "done" && !scanning && (
        <div className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-semibold"><Link2 className="size-4 text-primary" /> Devralma <Badge variant="outline">Faz 2 — siteye yazmaz</Badge></div>
              <p className="mt-1 text-sm text-muted-foreground">
                Eşleşen ürünleri mevcut Woo ürünüyle MSC&apos;ye bağlar (yeni ürün açmaz, kopya oluşturmaz). Fiyatlar <strong>mevcut haliyle korunur</strong>; hiçbir alan senkron edilmez.
                {(adopt?.needsReview ?? 0) > 0 && <><br /><span className="text-destructive">İsim uyuşmayan / çoklu-kaynak {adopt!.needsReview.toLocaleString("tr-TR")} ürün otomatik devralınmaz — &quot;⚠ İsim Uyuşmuyor&quot; / &quot;Çoklu Kaynak&quot; filtresinden inceleyip &quot;İncele&quot; ile doğru adayı seçin.</span></>}
              </p>
              {adopt && (
                <div className="mt-2 flex flex-wrap gap-4 text-sm tabular-nums">
                  <span>Devralındı: <strong className="text-emerald-600">{adopt.adopted.toLocaleString("tr-TR")}</strong></span>
                  <span>Aday: <strong>{adopt.candidates.toLocaleString("tr-TR")}</strong></span>
                  <span title="Şüpheli eşleşmeler otomatik devralınmaz; grid'den elle seçilirse devralınabilir">⚠ Hariç (şüpheli): <strong className="text-amber-600">{adopt.suspiciousExcluded.toLocaleString("tr-TR")}</strong></span>
                  <span title="Düşük isim benzerliği veya çoklu-kaynak SKU — 'Eşleşme > İncele' ile çözün. Otomatik devralınmaz.">⚠ İnceleme gerek: <strong className="text-destructive">{adopt.needsReview.toLocaleString("tr-TR")}</strong></span>
                  {adopt.rejected > 0 && <span>Yok sayılan: <strong>{adopt.rejected.toLocaleString("tr-TR")}</strong></span>}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {adopting ? (
                <Button variant="outline" onClick={() => { adoptCancelRef.current = true; }}><Square className="size-4" /> Durdur</Button>
              ) : (
                <>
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
                <span className="font-medium">Devralınıyor… <span className="tabular-nums text-primary">{adoptDone.toLocaleString("tr-TR")}</span> ürün bağlandı</span>
                <span className="text-xs text-muted-foreground">Siteye istek atılmıyor</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary" /></div>
            </div>
          )}
        </div>
      )}

      {sum?.status === "done" && !scanning && (adopt?.adopted ?? 0) > 0 && (
        <SyncPhase3 channelId={channelId} onChanged={loadAdopt} />
      )}

      {showGrid && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {filters.map((f) => <Button key={f.k} size="sm" variant={filt === f.k ? "secondary" : "ghost"} onClick={() => { setFilt(f.k); setReloadKey((k) => k + 1); }}>{f.label}</Button>)}
          </div>
          {/* Seçim yapınca eylem çubuğu grid'in hemen üstünde belirir (yukarıdaki Devralma kartını aramaya gerek yok). */}
          {sum?.status === "done" && selIds.length > 0 && !adopting && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
              <span className="text-sm font-medium"><span className="tabular-nums text-primary">{selIds.length.toLocaleString("tr-TR")}</span> ürün seçildi</span>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => { setSelIds([]); setReloadKey((k) => k + 1); }}>Seçimi Temizle</Button>
                <Button size="sm" onClick={() => setConfirm("selected")}><Link2 className="size-4" /> Seçilenleri Devral ({selIds.length})</Button>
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
              : <><strong>{(adopt?.candidates ?? 0).toLocaleString("tr-TR")}</strong> eşleşen ürün devralınacak (⚠ şüpheliler hariç).</>}
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Siteye <strong>hiçbir veri yazılmaz</strong> — yalnız Velocity&apos;de ürün kartı + bağ kurulur.</li>
            <li>Fiyatlar <strong>mevcut haliyle korunur</strong> (marj, mevcut fiyatı verecek şekilde hesaplanır).</li>
            <li>Ürünler &quot;Yayınlanan Ürünler&quot;e düşer; senkron alanları <strong>kapalı</strong> başlar.</li>
            <li>İstediğin an <strong>Geri Al</strong> ile tamamen geri sarılır.</li>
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

      {!scanning && (!sum || sum.status === "idle") && <p className="text-sm text-muted-foreground">Henüz tarama yapılmadı. &quot;Taramayı Başlat&quot; ile sitedeki tüm ürünleri havuzla eşleştirip kârlılık tablosunu çıkarın.</p>}

      <MatchResolveModal itemId={resolveId} onClose={() => setResolveId(null)} onResolved={() => { setReloadKey((k) => k + 1); loadAdopt(); getReconcileStatus(channelId).then(setSum); }} />
    </div>
  );
}
