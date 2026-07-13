"use client";
import React, { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { FeedRunEventRow, RunEventFilters } from "@velocity/db";
import { FileSpreadsheet } from "lucide-react";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { fmtVat, fmtPrice, currencySymbol } from "@/lib/feeds/format";
import { fetchRunEventsPage, fetchRunEventFacets } from "./actions";

const TYPE_LABEL: Record<string, string> = {
  updated: "Güncellendi",
  skipped_no_match: "Eşleşme yok", skipped_rule: "Kuralla atlandı", skipped_no_value: "MatchValue boş",
  mapping_failed: "Eşleştirme başarısız", http_error: "HTTP hatası", parse_error: "Ayrıştırma hatası", error: "Hata",
};
const TYPE_OPTIONS = Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }));

const EMPTY: RunEventFilters = {};

export function RunEventsGrid({ feedId, runId }: { feedId: string; runId: string }) {
  const [draft, setDraft] = useState<RunEventFilters>(EMPTY);
  const [filters, setFilters] = useState<RunEventFilters>(EMPTY);
  const [reloadKey, setReloadKey] = useState(0);
  const [facets, setFacets] = useState<{ currencies: string[]; stockUnits: string[] }>({ currencies: [], stockUnits: [] });

  React.useEffect(() => { fetchRunEventFacets(runId).then(setFacets).catch(() => {}); }, [runId]);

  const set = <K extends keyof RunEventFilters>(k: K, v: RunEventFilters[K]) => setDraft((d) => ({ ...d, [k]: v || undefined }));
  const apply = () => { setFilters(draft); setReloadKey((k) => k + 1); };
  const clear = () => { setDraft(EMPTY); setFilters(EMPTY); setReloadKey((k) => k + 1); };
  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "").length;

  const columns = useMemo<ColumnDef<FeedRunEventRow, unknown>[]>(() => [
    { id: "type", header: "Tür", cell: ({ row }) => {
      const t = row.original.type;
      const variant = row.original.level === "error" ? "destructive" : t === "updated" ? "success" : "secondary";
      return <Badge variant={variant}>{TYPE_LABEL[t] ?? t}</Badge>;
    } },
    { accessorKey: "productName", header: "Ürün Adı", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "productSku", header: "SKU", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) ?? "—"}</span> },
    { accessorKey: "productPrice", header: "Fiyat", cell: ({ row }) => fmtPrice(row.original.productPrice, row.original.productCurrency) },
    { accessorKey: "productCurrency", header: "Para Birimi", cell: ({ row }) => row.original.productCurrency ? `${currencySymbol(row.original.productCurrency)} ${row.original.productCurrency}` : "—" },
    { accessorKey: "productStock", header: "Stok", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "productStockUnit", header: "Stok Birimi", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "productVat", header: "KDV", cell: ({ row }) => fmtVat(row.original.productVat) },
    { accessorKey: "productRef", header: "Eşleştirme", enableSorting: false, cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) ?? "—"}</span> },
    { accessorKey: "message", header: "Açıklama", enableSorting: false, cell: ({ getValue }) => <span className="text-muted-foreground">{(getValue() as string) ?? ""}</span> },
    { accessorKey: "createdAt", header: "Zaman", cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{new Date(row.original.createdAt).toLocaleString("tr-TR")}</span> },
  ], []);

  const filtersSlot = (
    <div className="space-y-3">
      <Field label="Tür"><SearchSelect value={draft.type ?? ""} onChange={(v) => set("type", v)} options={TYPE_OPTIONS} /></Field>
      <Field label="Ürün Adı"><Input value={draft.productName ?? ""} onChange={(e) => set("productName", e.target.value)} /></Field>
      <Field label="SKU"><Input value={draft.sku ?? ""} onChange={(e) => set("sku", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Para Birimi"><SearchSelect value={draft.currency ?? ""} onChange={(v) => set("currency", v)} options={facets.currencies.map((c) => ({ value: c, label: `${currencySymbol(c)} ${c}` }))} /></Field>
        <Field label="Stok Birimi"><SearchSelect value={draft.stockUnit ?? ""} onChange={(v) => set("stockUnit", v)} options={facets.stockUnits.map((u) => ({ value: u, label: u }))} /></Field>
      </div>
      <Field label="KDV"><Input value={draft.vat ?? ""} onChange={(e) => set("vat", e.target.value)} placeholder="20…" /></Field>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button asChild variant="outline" size="sm">
          <a href={`/feeds/${feedId}/logs/export?runId=${runId}`} download>
            <FileSpreadsheet className="size-4" /> Excel&apos;e Aktar
          </a>
        </Button>
      </div>
      <DataGrid<FeedRunEventRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchRunEventsPage(runId, q, filters)}
        getRowId={(e) => e.id}
        searchPlaceholder="Ürün adı / SKU ile ara…"
        enableColumnToggle
        defaultSort={[{ id: "createdAt", desc: true }]}
        filtersSlot={filtersSlot}
        onApplyFilters={apply}
        onClearFilters={clear}
        activeFilterCount={activeCount}
        reloadKey={reloadKey}
      />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
