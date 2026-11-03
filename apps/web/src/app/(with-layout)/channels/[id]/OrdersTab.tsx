"use client";
// Site detayı > Siparişler: sitedeki siparişler (Woo REST; SmartStore salt-okunur). Liste önbellekten gelir; sipariş
// webhook'u ve siparişe yazan her işlem önbelleği geçersiz kılar. Toplu durum değiştirme yalnız WooCommerce.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { bulkSetOrderStatus, type WooOrder } from "./actions";
import { fetchCachedOrdersPage } from "./siteCacheActions";
import { WooWebhookCard } from "./WooWebhookCard";
import { CacheStamp, useSiteCacheVersion } from "./SiteCacheContext";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const ORDER_STATUS: Record<string, string> = { pending: "Bekliyor", processing: "Hazırlanıyor", "on-hold": "Beklemede", completed: "Tamamlandı", cancelled: "İptal", refunded: "İade", failed: "Başarısız" };
type OFilters = { status: string; from: string; to: string };
const O_NF: OFilters = { status: "", from: "", to: "" };
const DANGER_STATUS = new Set(["cancelled", "refunded", "failed"]);

export function OrdersTab({ channelId, isWoo }: { channelId: string; isWoo: boolean }) {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [filters, setFilters] = React.useState<OFilters>(O_NF);
  const [df, setDf] = React.useState<OFilters>(O_NF);
  const [stamp, setStamp] = React.useState<{ at?: number; cached?: boolean }>({});
  const [refreshing, setRefreshing] = React.useState(false);
  const freshRef = React.useRef(false);
  const version = useSiteCacheVersion();
  const firstVersion = React.useRef(version);
  React.useEffect(() => { if (version !== firstVersion.current) setReloadKey((k) => k + 1); }, [version]);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const fresh = freshRef.current; freshRef.current = false;
    try {
      const r = await fetchCachedOrdersPage(channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] }, filters, fresh);
      if (!r.ok) { toast.error(r.error ?? "Yüklenemedi"); return { rows: [], total: 0 }; }
      setStamp({ at: r.fetchedAt, cached: r.cached });
      return { rows: r.rows ?? [], total: r.total ?? 0 };
    } finally { if (fresh) setRefreshing(false); }
  }, [channelId, filters]);
  const refreshNow = () => { freshRef.current = true; setRefreshing(true); setReloadKey((k) => k + 1); };

  const columns = React.useMemo<ColumnDef<WooOrder, unknown>[]>(() => [
    { accessorKey: "number", header: "Sipariş", cell: ({ row }) => row.original.origin === "SmartStore" ? <span className="font-medium">#{row.original.number}</span> : <Link href={`/channels/${channelId}/orders/${row.original.id}`} className="font-medium text-primary hover:underline">#{row.original.number}</Link> },
    { accessorKey: "customer", header: "Müşteri", enableSorting: false, cell: ({ row }) => <span className="max-w-[200px] truncate">{row.original.customer}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ row }) => <Badge variant={row.original.status === "completed" ? "success" : "secondary"}>{ORDER_STATUS[row.original.status] ?? row.original.status}</Badge> },
    { accessorKey: "total", header: "Tutar", cell: ({ row }) => <span className="tabular-nums whitespace-nowrap">{row.original.total} {row.original.currency}</span> },
    { accessorKey: "date", header: "Tarih", cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{row.original.date ? new Date(row.original.date).toLocaleString("tr-TR") : "—"}</span> },
  ], [channelId]);

  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [newStatus, setNewStatus] = React.useState("processing");
  const [applying, setApplying] = React.useState(false);

  const applyStatus = async () => {
    if (DANGER_STATUS.has(newStatus) && !window.confirm(`${selIds.length} sipariş "${ORDER_STATUS[newStatus] ?? newStatus}" yapılacak. Bu işlem geri alınamaz. Devam edilsin mi?`)) return;
    setApplying(true);
    const r = await bulkSetOrderStatus(channelId, selIds.map(Number), newStatus);
    setApplying(false);
    if (r.ok) {
      toast.success(`${selIds.length} sipariş "${ORDER_STATUS[newStatus] ?? newStatus}" yapıldı`);
      setStatusOpen(false); setReloadKey((k) => k + 1);
    } else toast.error(r.error ?? "Değiştirilemedi");
  };

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>Durum</Label><SearchSelect value={df.status} onChange={(v) => setDf((f) => ({ ...f, status: v }))} options={Object.entries(ORDER_STATUS).map(([value, label]) => ({ value, label }))} /></div>
      <div className="space-y-1.5"><Label>Tarih Aralığı</Label><div className="flex items-center gap-2"><Input type="date" value={df.from} onChange={(e) => setDf((f) => ({ ...f, from: e.target.value }))} /><span className="text-muted-foreground">–</span><Input type="date" value={df.to} onChange={(e) => setDf((f) => ({ ...f, to: e.target.value }))} /></div></div>
    </div>
  );
  const activeCount = (filters.status ? 1 : 0) + (filters.from || filters.to ? 1 : 0);

  return (
    <div>
      {isWoo && <WooWebhookCard channelId={channelId} />}
      {!isWoo && <p className="mb-3 rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">SmartStore siparişleri salt-okunurdur; toplu durum değiştirme yalnız WooCommerce&apos;de kullanılabilir.</p>}
      {isWoo && selIds.length > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-md border bg-muted/30 px-3 py-2">
          <span className="text-sm text-muted-foreground">{selIds.length} sipariş seçili</span>
          <Button size="sm" onClick={() => setStatusOpen(true)}>Durumu Değiştir</Button>
        </div>
      )}
      <DataGrid
        columns={columns} fetcher={fetcher} getRowId={(o) => String(o.id)} reloadKey={reloadKey}
        enableSelection={isWoo} onSelectionChange={setSelIds} searchPlaceholder="Sipariş/müşteri ara…"
        toolbarLeft={<CacheStamp at={stamp.at} cached={stamp.cached} refreshing={refreshing} onRefresh={refreshNow} />}
        defaultSort={[{ id: "date", desc: true }]} filtersSlot={filtersSlot} activeFilterCount={activeCount}
        onApplyFilters={() => { setFilters(df); setReloadKey((k) => k + 1); }}
        onClearFilters={() => { setDf(O_NF); setFilters(O_NF); setReloadKey((k) => k + 1); }}
      />
      <Modal open={statusOpen} onClose={() => setStatusOpen(false)} title="Toplu Durum Değiştir" className="max-w-md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{selIds.length} sipariş için yeni durum seçin.</p>
          <div className="space-y-1.5">
            <Label>Yeni Durum</Label>
            <select className={sel} value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
              {Object.entries(ORDER_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button variant="outline" onClick={() => setStatusOpen(false)}>Vazgeç</Button>
            <Button disabled={applying} onClick={applyStatus}>{applying ? "Uygulanıyor…" : "Uygula"}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
