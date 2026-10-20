"use client";

import React from "react";
import type { OrphanSiteRow } from "@velocity/db";
import { ChevronLeft, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/Modal";
import { fetchOrphanProducts, repairOrphanProduct, deleteOrphanProduct } from "./orphanActions";

type OperationItem = { row: OrphanSiteRow; feedProductId?: string };
type Confirmation = { kind: "link" | "delete"; items: OperationItem[] };
type Failure = { id: string; name: string; error: string };
const selectClass = "h-9 rounded-md border border-input bg-background px-3 text-sm";
const errorText = (error: unknown) => error instanceof Error ? error.message : "Bağlantı hatası. Lütfen yeniden deneyin.";

export function OrphanProductsTab({ channelId, onOpenScan, onBusyChange }: {
  channelId: string;
  onOpenScan: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [rows, setRows] = React.useState<OrphanSiteRow[]>([]);
  const [scannedAt, setScannedAt] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const running = React.useRef(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [choices, setChoices] = React.useState<Record<string, string>>({});
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState("name");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(100);
  const [candidateRow, setCandidateRow] = React.useState<OrphanSiteRow | null>(null);
  const [confirmation, setConfirmation] = React.useState<Confirmation | null>(null);
  const [progress, setProgress] = React.useState<{ total: number; done: number; success: number; failed: number } | null>(null);
  const [failures, setFailures] = React.useState<Failure[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchOrphanProducts(channelId);
      if (!result.ok || !result.rows) throw new Error(result.error ?? "Ürün listesi alınamadı.");
      const nextRows = result.rows;
      setRows(nextRows);
      setScannedAt(result.scannedAt ?? null);
      setChoices(previous => Object.fromEntries(nextRows.flatMap(row => {
        const validPrevious = row.candidates.some(candidate => candidate.feedProductId === previous[row.id]);
        const choice = validPrevious ? previous[row.id] : row.recommendedFeedProductId;
        return choice && row.candidates.some(candidate => candidate.feedProductId === choice) ? [[row.id, choice]] : [];
      })));
      setSelected(new Set());
    } catch (error) { setLoadError(errorText(error)); }
    finally { setLoading(false); }
  }, [channelId]);

  React.useEffect(() => { void load(); }, [load]);
  React.useEffect(() => {
    if (!busy) return;
    const preventLeave = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventLeave);
    return () => window.removeEventListener("beforeunload", preventLeave);
  }, [busy]);

  const locked = busy || loading || !!loadError;
  const filtered = React.useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("tr-TR");
    return rows.filter(row => !needle || [row.name, row.sku, String(row.wooId), ...row.candidates.flatMap(candidate => [candidate.name, candidate.sku, candidate.supplierName, candidate.feedName])].join(" ").toLocaleLowerCase("tr-TR").includes(needle))
      .sort((a, b) => sort === "sku" ? a.sku.localeCompare(b.sku, "tr") : sort === "price" ? Number(b.price ?? 0) - Number(a.price ?? 0) : sort === "stock" ? (b.stock ?? 0) - (a.stock ?? 0) : a.name.localeCompare(b.name, "tr"));
  }, [rows, query, sort]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selectedRows = rows.filter(row => selected.has(row.id));
  const safeRows = filtered.filter(row => row.recommendedFeedProductId && row.candidates.some(candidate => candidate.feedProductId === row.recommendedFeedProductId));
  const selectedReady = selectedRows.length > 0 && selectedRows.every(row => row.candidates.some(candidate => candidate.feedProductId === choices[row.id]));
  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every(row => selected.has(row.id));
  const requestLink = (targets: OrphanSiteRow[], recommendedOnly = false) => {
    if (locked || running.current) return;
    setConfirmation({ kind: "link", items: targets.map(row => ({ row, feedProductId: recommendedOnly ? row.recommendedFeedProductId ?? undefined : choices[row.id] })) });
  };

  const run = async () => {
    if (!confirmation || running.current || locked) return;
    const operation = confirmation;
    running.current = true;
    setConfirmation(null);
    setBusy(true);
    onBusyChange(true);
    setFailures([]);
    let success = 0;
    let failed = 0;
    setProgress({ total: operation.items.length, done: 0, success, failed });
    try {
      // Her ürün ayrı sunucu çağrısı: uzun tek isteğin zaman aşımına girmesini önler.
      for (const item of operation.items) {
        try {
          if (operation.kind === "link" && !item.feedProductId) throw new Error("Kaynak ürün seçilmedi.");
          const result = operation.kind === "delete"
            ? await deleteOrphanProduct(channelId, item.row.id)
            : await repairOrphanProduct(channelId, item.row.id, item.feedProductId!);
          if (!result.ok) throw new Error(result.error ?? "İşlem tamamlanamadı.");
          success++;
        } catch (error) {
          failed++;
          setFailures(previous => [...previous, { id: item.row.id, name: item.row.name, error: errorText(error) }]);
        }
        setProgress({ total: operation.items.length, done: success + failed, success, failed });
      }
    } finally {
      await load();
      running.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      <Card><CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">Bağlantısız Ürünler <Badge variant="secondary">{rows.length.toLocaleString("tr-TR")}</Badge></h2>
            <p className="mt-1 text-sm text-muted-foreground">Sitede bulunan, PivoXML yayın kaydına bağlı olmayan ürünleri kaynak ürünle eşleştirin veya siteden silin.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy || loading} onClick={() => void load()}><RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} />Listeyi yenile</Button>
            <Button variant="outline" size="sm" disabled={busy || loading} onClick={onOpenScan}>Devralma · Siteyi Tara</Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Son site taraması: {scannedAt ? new Date(scannedAt).toLocaleString("tr-TR") : "Henüz tarama yok"}. Liste son taramaya dayanır; her işlem öncesinde ürünün canlı durumu yeniden doğrulanır. Tam tarama için Devralma sekmesindeki “Siteyi Tara” işlemini kullanın.</p>
        <p className="rounded-md bg-muted p-3 text-sm">Yayına bağlama, seçilen feed ve kanal fiyat kurallarıyla sonraki fiyat/stok senkronlarını başlatır. Bağlanan ürünlerde yalnız fiyat ve stok senkronu açılır; sitedeki açıklama ve görseller korunur.</p>
      </CardContent></Card>

      {loadError && <div role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{loadError} Listeyi yenileyerek tekrar deneyin; eski liste üzerinde işlem yapılamaz.</div>}
      {progress && <div role="status" aria-live="polite" className="rounded-lg border bg-card p-4 text-sm">
        <div className="flex items-center gap-2">{busy && <Loader2 className="size-4 animate-spin" />}<strong>{busy ? "İşlem sürüyor" : "İşlem tamamlandı"}</strong> · {progress.done}/{progress.total} · {progress.success} başarılı · {progress.failed} hatalı</div>
        {busy && <p className="mt-1 text-muted-foreground">Ürünler sırayla işleniyor. İşlem bitene kadar bu sayfada kalın.</p>}
        {failures.length > 0 && <ul className="mt-3 max-h-48 space-y-1 overflow-auto text-destructive">{failures.map(failure => <li key={failure.id} className="break-words"><strong>{failure.name}</strong>: {failure.error}</li>)}</ul>}
      </div>}

      <Card className="min-w-0"><CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Bağlantısız ürünlerde ara" placeholder="Ürün, SKU, tedarikçi veya feed ara…" value={query} disabled={busy} onChange={event => { setQuery(event.target.value); setPage(1); }} className="min-w-0 flex-1 basis-64" />
          <select aria-label="Sıralama" value={sort} disabled={busy} onChange={event => { setSort(event.target.value); setPage(1); }} className={selectClass}><option value="name">Ürün adı · A–Z</option><option value="sku">SKU · A–Z</option><option value="price">Fiyat · Azalan</option><option value="stock">Stok · Azalan</option></select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">{selectedRows.length} seçili · {filtered.length} sonuç</span>
          <Button size="sm" disabled={locked || !selectedReady} onClick={() => requestLink(selectedRows)}>Seçilenleri bağla ({selectedRows.length})</Button>
          <Button size="sm" variant="outline" disabled={locked || !safeRows.length} onClick={() => requestLink(safeRows, true)}>Güvenli eşleşenleri bağla ({safeRows.length})</Button>
          <Button size="sm" variant="destructive" disabled={locked || !selectedRows.length} onClick={() => setConfirmation({ kind: "delete", items: selectedRows.map(row => ({ row })) })}>Seçilenleri siteden sil ({selectedRows.length})</Button>
        </div>
        <p className="text-xs text-muted-foreground">Güvenli eşleşenler, aramanıza uyan tüm sayfalardaki önerilen kaynakları kullanır. Birden fazla aday varsa kaynağı siz seçin. Seçili ürünlerin tamamında kaynak seçilmeden toplu bağlama açılmaz.</p>
        <div className="max-w-full overflow-x-auto rounded-md border">
          <table className="w-full table-fixed text-left text-sm" style={{ minWidth: 780 }}>
            <thead className="bg-muted/50"><tr><th className="w-10 p-3"><input type="checkbox" aria-label="Bu sayfadaki tüm ürünleri seç" disabled={locked || !visibleRows.length} checked={allVisibleSelected} onChange={event => { const checked = event.target.checked; setSelected(previous => { const next = new Set(previous); visibleRows.forEach(row => checked ? next.add(row.id) : next.delete(row.id)); return next; }); }} /></th><th className="w-[29%] p-3">Sitedeki ürün</th><th className="w-[14%] p-3">Fiyat / Stok</th><th className="p-3">Kaynak / Tedarikçi</th><th className="w-36 p-3">İşlem</th></tr></thead>
            <tbody>{loading && !rows.length ? <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Liste yükleniyor…</td></tr> : !visibleRows.length ? <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">{query ? "Aramanızla eşleşen ürün bulunamadı." : scannedAt ? "Bağlantısız ürün bulunamadı." : "Henüz tarama yok. Devralma sekmesinden siteyi tarayın."}</td></tr> : visibleRows.map(row => {
              const candidate = row.candidates.find(item => item.feedProductId === choices[row.id]);
              const failure = failures.find(item => item.id === row.id);
              return <tr key={row.id} className="border-t align-top"><td className="p-3"><input type="checkbox" aria-label={`${row.name} ürününü seç`} checked={selected.has(row.id)} disabled={locked} onChange={event => { const checked = event.target.checked; setSelected(previous => { const next = new Set(previous); checked ? next.add(row.id) : next.delete(row.id); return next; }); }} /></td>
                <td className="break-words p-3"><p className="font-medium">{row.name}</p><p className="mt-1 text-xs text-muted-foreground">SKU: {row.sku || "—"} · Woo #{row.wooId}</p>{failure && <p className="mt-2 text-xs text-destructive">{failure.error}</p>}</td>
                <td className="p-3"><p>{row.price == null ? "—" : Number(row.price).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</p><p className="mt-1 text-xs text-muted-foreground">Stok: {row.stock ?? "—"}</p></td>
                <td className="break-words p-3">{candidate ? <><p className="font-medium">{candidate.supplierName}</p><p className="text-xs text-muted-foreground">{candidate.feedName}</p><p className="mt-1 text-xs">{candidate.name} · {candidate.sku || "SKU yok"}</p>{row.recommendedFeedProductId === candidate.feedProductId && <Badge variant="secondary" className="mt-1">Güvenli eşleşme</Badge>}</> : <p className="text-xs text-muted-foreground">{row.candidates.length ? `${row.candidates.length} aday · Kaynak seçimi gerekli` : "Uygun kaynak yok · Bağlanamaz"}</p>}
                  {row.candidates.length > 0 && <Button size="sm" variant="outline" className="mt-2" disabled={locked} onClick={() => setCandidateRow(row)}>{candidate ? "Kaynağı değiştir" : "Kaynak seç"}</Button>}
                </td><td className="space-y-2 p-3"><Button size="sm" className="w-full" disabled={locked || !candidate} onClick={() => requestLink([row])}>Yayına bağla</Button><Button size="sm" variant="outline" className="w-full text-destructive" disabled={locked} onClick={() => setConfirmation({ kind: "delete", items: [{ row }] })}>Siteden sil</Button></td></tr>;
            })}</tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <label className="flex items-center gap-2">Sayfa başına<select className={selectClass} value={pageSize} disabled={busy} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}><option value={100}>100</option><option value={500}>500</option><option value={1000}>1000</option></select></label>
          <div className="flex items-center gap-3"><span>{currentPage} / {pageCount}</span><Button variant="outline" size="icon" aria-label="Önceki sayfa" disabled={busy || currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft /></Button><Button variant="outline" size="icon" aria-label="Sonraki sayfa" disabled={busy || currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight /></Button></div>
        </div>
      </CardContent></Card>

      <Modal open={!!candidateRow} onClose={() => setCandidateRow(null)} title="Kaynak ürünü seç">
        {candidateRow && <div className="space-y-3"><p className="break-words text-sm font-medium">{candidateRow.name} · {candidateRow.sku}</p><p className="text-sm text-muted-foreground">Tedarikçi, feed ve ürün adını kontrol ederek bağlanacak kaynağı seçin.</p>{candidateRow.candidates.map(candidate => <label key={candidate.feedProductId} className="flex cursor-pointer items-start gap-3 rounded-md border p-3"><input type="radio" name="orphan-source" className="mt-1" disabled={busy} checked={choices[candidateRow.id] === candidate.feedProductId} onChange={() => setChoices(previous => ({ ...previous, [candidateRow.id]: candidate.feedProductId }))} /><div className="min-w-0 break-words text-sm"><p className="font-semibold">{candidate.supplierName} · {candidate.feedName}</p><p>{candidate.name}</p><p className="text-xs text-muted-foreground">SKU: {candidate.sku || "—"} · {candidate.mscId ? "Mevcut satış kartı" : "Yeni satış kartı oluşturulur"}</p>{candidateRow.recommendedFeedProductId === candidate.feedProductId && <Badge variant="secondary" className="mt-1">Önerilen güvenli eşleşme</Badge>}</div></label>)}<div className="flex justify-end"><Button onClick={() => setCandidateRow(null)}>Seçimi tamamla</Button></div></div>}
      </Modal>
      <Modal open={!!confirmation} onClose={() => setConfirmation(null)} title={confirmation?.kind === "delete" ? "Ürünleri siteden kalıcı sil" : "Ürünleri yayına bağla"}>
        {confirmation && <div className="space-y-4"><p className="text-sm">{confirmation.kind === "delete" ? `${confirmation.items.length} ürün WooCommerce sitesinden kalıcı olarak silinecek. Bu işlem geri alınamaz.` : `${confirmation.items.length} ürün seçilen kaynaklara bağlanacak. Feed ve kanal fiyat kurallarıyla gelecek fiyat/stok güncellemeleri başlayacak.`}</p><ul className="max-h-64 space-y-2 overflow-auto rounded-md border p-3 text-sm">{confirmation.items.map(item => {
          const source = item.row.candidates.find(candidate => candidate.feedProductId === item.feedProductId);
          return <li key={item.row.id} className="break-words"><strong>{item.row.name}</strong> · {item.row.sku || `Woo #${item.row.wooId}`}{source && <p className="text-xs text-muted-foreground">{source.supplierName} / {source.feedName} → {source.name}</p>}</li>;
        })}</ul><div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => setConfirmation(null)}>Vazgeç</Button><Button variant={confirmation.kind === "delete" ? "destructive" : "default"} disabled={locked} onClick={() => void run()}>{confirmation.kind === "delete" ? `${confirmation.items.length} ürünü kalıcı sil` : `${confirmation.items.length} ürünü bağla`}</Button></div></div>}
      </Modal>
    </div>
  );
}
