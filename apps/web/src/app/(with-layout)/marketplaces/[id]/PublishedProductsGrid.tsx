"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Coins } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { ChannelPublicationRow, ChannelPubFilter, ChannelPubFacets } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery } from "@/components/common/DataGrid";
import { confirmDialog } from "@/lib/confirm";
import { listChannelPubGrid, getChannelPubFacets, bulkUnpublishMp } from "../actions";
import { BulkMargin } from "./BulkMargin";

const money = (n: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(n);
const STATUS_LABEL: Record<string, string> = { published: "Yayında", draft: "Taslak", removed: "Kaldırıldı" };
const STATUS_TONE = (s: string): "success" | "secondary" | "destructive" => s === "published" ? "success" : s === "removed" ? "destructive" : "secondary";

/** Bir kanalda yayınlanan ürünler — yerel veri: zengin filtre + sıralama + toplu işlem. Provider-agnostik. */
export function PublishedProductsGrid({ channelId, mpLabel, skuOf, onNew, onEdit, reloadSignal }: {
  channelId: string;
  mpLabel: string;
  skuOf: (r: ChannelPublicationRow) => string;   // externalSku (TY=barkod / HB=merchantSku) — toplu işlem anahtarı
  onNew: () => void;
  onEdit: (r: ChannelPublicationRow) => void;
  reloadSignal: number;
}) {
  const [bump, setBump] = React.useState(0);
  const [facets, setFacets] = React.useState<ChannelPubFacets | null>(null);
  const [applied, setApplied] = React.useState<ChannelPubFilter>({});
  const [draft, setDraft] = React.useState<ChannelPubFilter>({});
  const [rowsRef, setRowsRef] = React.useState<Record<string, ChannelPublicationRow>>({});
  const [selSkus, setSelSkus] = React.useState<string[]>([]);
  const [marginOpen, setMarginOpen] = React.useState(false);
  const reloadKey = reloadSignal + bump;

  React.useEffect(() => { getChannelPubFacets(channelId).then(setFacets); }, [channelId, reloadSignal]);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const r = await listChannelPubGrid(channelId, q, applied);
    setRowsRef(Object.fromEntries(r.rows.map((x) => [x.mscId, x])));
    return r;
  }, [channelId, applied]);

  const activeCount = (applied.brand ? 1 : 0) + (applied.category ? 1 : 0) + (applied.status ? 1 : 0)
    + (applied.minPrice != null ? 1 : 0) + (applied.maxPrice != null ? 1 : 0) + (applied.minStock != null ? 1 : 0) + (applied.maxStock != null ? 1 : 0);

  const bulkRemove = async () => {
    if (!(await confirmDialog({ text: `${selSkus.length} ürün ${mpLabel}'de satıştan kaldırılsın mı (stok 0)?`, danger: true, confirmText: "Kaldır" }))) return;
    const r = await bulkUnpublishMp(channelId, selSkus);
    if (r.ok) { toast.success(`${r.removed} ürün satıştan kaldırıldı${r.failed ? `, ${r.failed} başarısız` : ""}.`); setBump((b) => b + 1); } else toast.error(r.error ?? "Başarısız");
  };

  const columns = React.useMemo<ColumnDef<ChannelPublicationRow, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => row.original.image
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={row.original.image} alt="" className="size-10 rounded border object-cover" /> : <div className="size-10 rounded border bg-muted" /> },
    { accessorKey: "name", header: "Ürün", cell: ({ row }) => <span className="block max-w-[280px] truncate font-medium" title={row.original.name}>{row.original.name}</span> },
    { id: "sku", header: "SKU / Barkod", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku ?? row.original.externalSku ?? "—"}{row.original.barcode ? ` · ${row.original.barcode}` : ""}</span> },
    { accessorKey: "category", header: "Kategori", enableSorting: false, cell: ({ row }) => <span className="text-xs">{row.original.category ?? "—"}</span> },
    { accessorKey: "brand", header: "Marka", enableSorting: false, cell: ({ row }) => <span className="text-xs">{row.original.brand ?? "—"}</span> },
    { accessorKey: "price", header: "Fiyat", cell: ({ row }) => (
      <div className="tabular-nums">{money(row.original.listPrice)}{row.original.markupPct != null && <span className="ml-1 text-[10px] text-muted-foreground">+%{row.original.markupPct}</span>}</div>
    ) },
    { accessorKey: "stock", header: "Stok", cell: ({ row }) => <span className="tabular-nums">{row.original.stock}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ row }) => <Badge variant={STATUS_TONE(row.original.status)}>{STATUS_LABEL[row.original.status] ?? row.original.status}</Badge> },
    { id: "lastPublished", accessorKey: "lastPublishedAt", header: "Yayın Tarihi", cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{row.original.lastPublishedAt ? new Date(row.original.lastPublishedAt).toLocaleDateString("tr-TR") : "—"}</span> },
    { id: "edit", header: "İşlem", enableSorting: false, cell: ({ row }) => <Button size="sm" variant="outline" onClick={() => onEdit(row.original)}>Düzenle</Button> },
  ], [onEdit]);

  const filtersSlot = (
    <>
      <FilterField label="Durum"><SearchSelect value={draft.status ?? ""} onChange={(v) => setDraft((d) => ({ ...d, status: v || undefined }))} allLabel="Tümü" options={[{ value: "published", label: "Yayında" }, { value: "draft", label: "Taslak" }, { value: "removed", label: "Kaldırıldı" }]} /></FilterField>
      <FilterField label="Marka"><SearchSelect value={draft.brand ?? ""} onChange={(v) => setDraft((d) => ({ ...d, brand: v || undefined }))} allLabel="Tümü" options={(facets?.brands ?? []).map((b) => ({ value: b, label: b }))} /></FilterField>
      <FilterField label="Kategori"><SearchSelect value={draft.category ?? ""} onChange={(v) => setDraft((d) => ({ ...d, category: v || undefined }))} allLabel="Tümü" options={(facets?.categories ?? []).map((c) => ({ value: c, label: c }))} /></FilterField>
      <div className="grid grid-cols-2 gap-3">
        <FilterField label="Min. Fiyat"><Input type="number" min="0" value={draft.minPrice ?? ""} onChange={(e) => setDraft((d) => ({ ...d, minPrice: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
        <FilterField label="Maks. Fiyat"><Input type="number" min="0" value={draft.maxPrice ?? ""} onChange={(e) => setDraft((d) => ({ ...d, maxPrice: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
        <FilterField label="Min. Stok"><Input type="number" min="0" value={draft.minStock ?? ""} onChange={(e) => setDraft((d) => ({ ...d, minStock: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
        <FilterField label="Maks. Stok"><Input type="number" min="0" value={draft.maxStock ?? ""} onChange={(e) => setDraft((d) => ({ ...d, maxStock: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
      </div>
    </>
  );

  return (
    <div className="space-y-3">
      <Modal open={marginOpen} onClose={() => setMarginOpen(false)} title="Toplu Kâr Marjı Ata" className="max-w-sm">
        <BulkMargin channelId={channelId} skus={selSkus} onDone={() => { setMarginOpen(false); setBump((b) => b + 1); }} />
      </Modal>

      <DataGrid<ChannelPublicationRow>
        columns={columns}
        fetcher={fetcher}
        getRowId={(r) => r.mscId}
        reloadKey={reloadKey}
        defaultSort={[{ id: "lastPublished", desc: true }]}
        searchPlaceholder="Ad / SKU / barkod ara…"
        enableColumnToggle
        enableSelection
        onSelectionChange={(ids) => setSelSkus(ids.map((id) => rowsRef[id] && skuOf(rowsRef[id])).filter(Boolean) as string[])}
        filtersSlot={filtersSlot}
        activeFilterCount={activeCount}
        onApplyFilters={() => setApplied(draft)}
        onClearFilters={() => { setDraft({}); setApplied({}); }}
        toolbarLeft={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onNew}><Plus className="size-4" /> Yeni Ürün Gönder</Button>
            {selSkus.length > 0 && <>
              <Button size="sm" variant="outline" onClick={() => setMarginOpen(true)}><Coins className="size-4" /> Toplu Kâr Marjı ({selSkus.length})</Button>
              <Button size="sm" variant="outline" className="text-destructive" onClick={bulkRemove}>Satıştan Kaldır</Button>
            </>}
          </div>
        }
      />
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}
