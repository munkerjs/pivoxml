"use client";
// Ürün Analizleri tablosu: tüm AI analizleri + satıra tıklayınca tam analiz modalı.
import React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { AnalysisListRow, AnalysisResult } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { fetchAnalysesPage } from "./actions";

const dt = (v: string) => new Date(v).toLocaleDateString("tr-TR");
const productHref = (r: AnalysisListRow) => (r.mscId ? `/msc/${r.mscId}` : null);

export function AnalysesGrid() {
  const [detail, setDetail] = React.useState<AnalysisListRow | null>(null);

  const columns = React.useMemo<ColumnDef<AnalysisListRow, unknown>[]>(() => [
    {
      accessorKey: "productName", header: "Ürün", enableSorting: true,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <button className="min-w-0 text-left" onClick={() => setDetail(r)}>
            <div className="truncate font-medium text-foreground hover:underline">{r.productName || "—"}</div>
            {r.sector && <div className="truncate text-xs text-muted-foreground">{r.sector}</div>}
          </button>
        );
      },
    },
    { accessorKey: "category", header: "Kategori", cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "keywordCount", header: "Anahtar Kelime", enableSorting: false, cell: ({ getValue }) => <Badge variant="outline">{Number(getValue())}</Badge> },
    {
      accessorKey: "summary", header: "Özet", enableSorting: false,
      cell: ({ getValue }) => <span className="line-clamp-2 max-w-md text-xs text-muted-foreground">{(getValue() as string) || "—"}</span>,
    },
    { accessorKey: "model", header: "Model", cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "createdAt", header: "Tarih", cell: ({ getValue }) => dt(getValue() as string) },
  ], []);

  const rowActions = (r: AnalysisListRow): RowAction[] => {
    const acts: RowAction[] = [{ label: "Analizi Gör", onClick: () => setDetail(r) }];
    const href = productHref(r);
    if (href) acts.push({ label: "Ürüne Git", onClick: () => { window.location.href = href; } });
    return acts;
  };

  return (
    <>
      <DataGrid<AnalysisListRow>
        columns={columns}
        fetcher={fetchAnalysesPage}
        getRowId={(r) => r.id}
        enableColumnToggle
        enableSortMenu
        defaultSort={[{ id: "createdAt", desc: true }]}
        rowActions={rowActions}
        searchPlaceholder="Ürün adı / kategori ara…"
      />
      {detail && <AnalysisModal row={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function Section({ title, items }: { title: string; items?: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <ul className="list-disc space-y-0.5 pl-5 text-sm">{items.map((it, i) => <li key={i}>{it}</li>)}</ul>
    </div>
  );
}

function AnalysisModal({ row, onClose }: { row: AnalysisListRow; onClose: () => void }) {
  const r: AnalysisResult = row.result;
  const href = productHref(row);
  return (
    <Modal open onClose={onClose} title={row.productName || "Ürün Analizi"} className="max-w-3xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {row.category && <Badge variant="outline">{row.category}</Badge>}
          {row.model && <Badge variant="secondary">{row.model}</Badge>}
          <span>{dt(row.createdAt)}</span>
          {href && <Link href={href} className="ml-auto text-primary hover:underline">Ürüne git →</Link>}
        </div>

        {r?.summary && <p className="rounded-md bg-muted/50 p-3 text-sm">{r.summary}</p>}
        {r?.sector && (
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sektör Analizi</h4>
            <p className="text-sm">{r.sector}</p>
          </div>
        )}

        {r?.keywords?.length > 0 && (
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Anahtar Kelimeler</h4>
            <div className="flex flex-wrap gap-1">{r.keywords.map((k, i) => <Badge key={i} variant="outline">{k}</Badge>)}</div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Section title="Trendler" items={r?.trends} />
          <Section title="Pazarlama" items={r?.marketing} />
          <Section title="SEO" items={r?.seo} />
          <Section title="GEO (Üretken Motor)" items={r?.geo} />
          <Section title="İçerik Hiyerarşisi" items={r?.contentHierarchy} />
          <Section title="Stok Önerilen Aylar" items={r?.stockMonths} />
          <Section title="Pazarlama Önerilen Aylar" items={r?.marketingMonths} />
        </div>

        {r?.salesForecast?.length > 0 && (
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Satış Tahmini</h4>
            <ul className="space-y-0.5 text-sm">
              {r.salesForecast.map((f, i) => <li key={i}><span className="font-medium">{f.period}:</span> {f.note}</li>)}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
