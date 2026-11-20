"use client";
// Müşteriler tablosu: sipariş havuzundan gruplanmış müşteriler (sipariş sayısı / harcama / net kâr / son sipariş).
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataGrid, type RowAction } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { fetchCustomersPage, type CustomerGridRow } from "./actions";

const SRC_LABEL: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const money = (v: number) => `₺${v.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dt = (v: string | null) => (v ? new Date(v).toLocaleDateString("tr-TR") : "—");
const href = (k: string) => `/customers/${encodeURIComponent(k)}`;

export function CustomersGrid({ tiers = {} }: { tiers?: Record<string, { name: string; percent: number }> }) {
  const router = useRouter();

  const columns = React.useMemo<ColumnDef<CustomerGridRow, unknown>[]>(() => [
    {
      accessorKey: "name", header: "Müşteri", enableSorting: true,
      cell: ({ row }) => {
        const c = row.original;
        return (
          <Link href={href(c.key)} className="min-w-0">
            <div className="truncate font-medium text-foreground hover:underline">{c.name || c.email || c.phone || "—"}</div>
            {(c.email || c.phone) && <div className="truncate text-xs text-muted-foreground">{c.email || c.phone}</div>}
          </Link>
        );
      },
    },
    {
      accessorKey: "sources", header: "Kanallar", enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.sources.map((s) => <Badge key={s} variant="outline" className="text-[10px]">{SRC_LABEL[s] ?? s}</Badge>)}
        </div>
      ),
    },
    { accessorKey: "orders", header: "Sipariş", cell: ({ getValue }) => <span className="tabular-nums">{Number(getValue())}</span> },
    { accessorKey: "revenue", header: "Toplam Harcama", cell: ({ getValue }) => <span className="tabular-nums">{money(Number(getValue()))}</span> },
    {
      accessorKey: "profit", header: "Net Kâr",
      cell: ({ getValue }) => { const v = Number(getValue()); return <span className={`tabular-nums ${v < 0 ? "text-destructive" : v > 0 ? "text-emerald-600" : ""}`}>{money(v)}</span>; },
    },
    {
      accessorKey: "tierId", header: "Tip", enableSorting: false,
      cell: ({ getValue }) => { const t = tiers[getValue() as string]; return t ? <Badge variant="secondary">{t.name} · %{t.percent}</Badge> : <span className="text-muted-foreground">—</span>; },
    },
    { accessorKey: "taxId", header: "Vergi/TC No", cell: ({ getValue }) => (getValue() as string) || "—" },
    { accessorKey: "lastOrder", header: "Son Sipariş", cell: ({ getValue }) => dt(getValue() as string | null) },
  ], [tiers]);

  const rowActions = (c: CustomerGridRow): RowAction[] => [
    { label: "Detay", onClick: () => router.push(href(c.key)) },
  ];

  return (
    <DataGrid<CustomerGridRow>
      columns={columns}
      fetcher={fetchCustomersPage}
      getRowId={(c) => c.key}
      enableColumnToggle
      enableSortMenu
      defaultSort={[{ id: "lastOrder", desc: true }]}
      rowActions={rowActions}
      searchPlaceholder="Ad, e-posta, telefon, vergi no ara…"
    />
  );
}
