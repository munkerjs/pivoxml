"use client";
import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import type { PurchaseOrderRow, PurchaseOrderStatus, PaymentStatus, PoFilter, SupplierBalance } from "@velocity/db";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { fetchPurchaseOrders } from "../actions";
import { PO_LABEL, PO_TONE } from "../poStatus";

const money = (v: string | number, cur: string) => Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 2 }) + " " + cur;
const dt = (d: Date | null) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");
const STATUSES: PurchaseOrderStatus[] = ["draft", "sent", "confirmed", "partial", "received", "cancelled"];
const PAY_LABEL: Record<PaymentStatus, string> = { unpaid: "Ödenmedi", partial: "Kısmi", paid: "Ödendi" };
const PAY_TONE: Record<PaymentStatus, string> = { unpaid: "bg-destructive/10 text-destructive", partial: "bg-amber-500/10 text-amber-600", paid: "bg-emerald-500/10 text-emerald-600" };

export default function OrdersClient({ stats, balances = [] }: { stats: { byStatus: Record<string, number>; openTotal: number; draft: number }; balances?: SupplierBalance[] }) {
  const [statusDraft, setStatusDraft] = React.useState("");
  const [statusSel, setStatusSel] = React.useState("");

  const fetcher = React.useCallback((q: DataGridQuery) => fetchPurchaseOrders(q, statusSel ? { status: statusSel as PurchaseOrderStatus } : undefined), [statusSel]);

  const columns = React.useMemo<ColumnDef<PurchaseOrderRow, unknown>[]>(() => [
    { accessorKey: "code", header: "Kod", cell: ({ row }) => <Link href={`/purchasing/orders/${row.original.id}`} className="font-mono font-medium text-primary hover:underline">{row.original.code}</Link> },
    { accessorKey: "supplierName", header: "Tedarikçi", enableSorting: false, cell: ({ row }) => <span>{row.original.supplierName ?? <span className="text-muted-foreground">Tedarikçisiz</span>}</span> },
    { accessorKey: "status", header: "Durum", enableSorting: false, cell: ({ row }) => { const s = row.original.status; return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${PO_TONE[s]}`}>{PO_LABEL[s]}</span>; } },
    { accessorKey: "itemCount", header: "Kalem", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.itemCount}</span> },
    { accessorKey: "total", header: "Tutar", cell: ({ row }) => <span className="tabular-nums font-medium">{money(row.original.total, row.original.currency)}</span> },
    { accessorKey: "paymentStatus", header: "Ödeme", enableSorting: false, cell: ({ row }) => { const p = row.original.paymentStatus; return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${PAY_TONE[p]}`}>{PAY_LABEL[p]}</span>; } },
    { accessorKey: "createdAt", header: "Oluşturma", cell: ({ row }) => <span className="text-muted-foreground">{dt(row.original.createdAt)}</span> },
  ], []);

  const kpis = [
    { label: "Taslak", value: stats.draft },
    { label: "Açık Sipariş Tutarı", value: stats.openTotal.toLocaleString("tr-TR", { maximumFractionDigits: 0 }) + " ₺" },
    { label: "Teslim Alınan", value: stats.byStatus["received"] ?? 0 },
  ];

  const filtersSlot = (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">Durum</label>
      <select value={statusDraft} onChange={(e) => setStatusDraft(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Tümü</option>
        {STATUSES.map((s) => <option key={s} value={s}>{PO_LABEL[s]}</option>)}
      </select>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        {kpis.map((k) => (
          <Card key={k.label}><CardContent className="py-4">
            <p className="text-sm text-muted-foreground">{k.label}</p>
            <p className="text-2xl font-bold tabular-nums">{k.value}</p>
          </CardContent></Card>
        ))}
      </div>
      {balances.length > 0 && (
        <Card><CardContent className="pt-6">
          <h3 className="mb-3 text-sm font-semibold">Tedarikçilere Açık Borçlar</h3>
          <div className="space-y-1.5">
            {balances.map((b) => (
              <div key={b.supplierId ?? "none"} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{b.supplierName} <span className="text-xs text-muted-foreground">· {b.poCount} sipariş</span></span>
                <span className="shrink-0 font-semibold tabular-nums text-destructive">{money(b.openDebt, b.currency)}</span>
              </div>
            ))}
          </div>
        </CardContent></Card>
      )}
      <div className="flex justify-end">
        <Button asChild><Link href="/purchasing/orders/new"><Plus className="size-4" /> Yeni Sipariş</Link></Button>
      </div>
      <DataGrid<PurchaseOrderRow>
        columns={columns}
        fetcher={fetcher}
        getRowId={(r) => r.id}
        searchPlaceholder="Kod / not ara…"
        filtersSlot={filtersSlot}
        activeFilterCount={statusSel ? 1 : 0}
        onApplyFilters={() => setStatusSel(statusDraft)}
        onClearFilters={() => { setStatusDraft(""); setStatusSel(""); }}
      />
    </div>
  );
}
