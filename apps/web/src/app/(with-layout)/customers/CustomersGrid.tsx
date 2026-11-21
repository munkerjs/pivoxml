"use client";
// Müşteriler tablosu: sipariş havuzundan gruplanmış müşteriler (sipariş sayısı / harcama / net kâr / son sipariş).
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataGrid, type RowAction } from "@/components/Common/DataGrid";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import type { CustomerListFilters } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchCustomersPage, syncSiteCustomersNow, type CustomerGridRow } from "./actions";

const SRC_LABEL: Record<string, string> = { woocommerce: "WooCommerce", trendyol: "Trendyol", hepsiburada: "Hepsiburada", n11: "N11", smartstore: "SmartStore", shop: "Dükkan" };
const money = (v: number) => `₺${v.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dtTime = (v: string | null | undefined) => (v ? new Date(v).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—");
const EMPTY: Filters = { orderFrom: "", orderTo: "", activeFrom: "", activeTo: "", orderState: "", hasCart: false };
type Filters = { orderFrom: string; orderTo: string; activeFrom: string; activeTo: string; orderState: "" | "has" | "none"; hasCart: boolean };
const dt = (v: string | null) => (v ? new Date(v).toLocaleDateString("tr-TR") : "—");
const href = (k: string) => `/customers/${encodeURIComponent(k)}`;

export function CustomersGrid({ tiers = {}, syncedAt = null }: { tiers?: Record<string, { name: string; percent: number }>; syncedAt?: string | null }) {
  const router = useRouter();
  const [reloadKey, setReloadKey] = React.useState(0);
  const [f, setF] = React.useState<Filters>(EMPTY);
  const applied = React.useRef<Filters>(EMPTY);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((p) => ({ ...p, [k]: v }));
  const fetcher = React.useCallback((q: Parameters<typeof fetchCustomersPage>[0]) => {
    const a = applied.current;
    const flt: CustomerListFilters = { orderFrom: a.orderFrom, orderTo: a.orderTo, activeFrom: a.activeFrom, activeTo: a.activeTo,
      orderState: a.orderState || undefined, hasCart: a.hasCart };
    return fetchCustomersPage(q, flt);
  }, []);
  const apply = () => { applied.current = f; setReloadKey((k) => k + 1); };
  const clear = () => { setF(EMPTY); applied.current = EMPTY; setReloadKey((k) => k + 1); };
  const a = applied.current;
  const activeCount = [a.orderFrom || a.orderTo, a.activeFrom || a.activeTo, a.orderState, a.hasCart].filter(Boolean).length;

  const [syncing, setSyncing] = React.useState(false);
  const syncNow = async () => {
    setSyncing(true);
    try {
      const r = await syncSiteCustomersNow();
      const bad = r.results.filter((x) => !x.ok);
      const got = r.results.reduce((n, x) => n + x.count, 0);
      if (!r.results.length) toast.warning("Taranacak WooCommerce sitesi yok.");
      else if (bad.length) toast.warning(`${got} üye bilgisi alındı. Alınamayan: ${bad.map((x) => `${x.site} (${x.note ?? "hata"})`).join(", ")}`, { duration: 10000 });
      else toast.success(`${got} üye bilgisi alındı.`);
      setReloadKey((k) => k + 1);
    } catch { toast.error("Siteler taranamadı (bağlantı hatası)."); }
    finally { setSyncing(false); }
  };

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
    { accessorKey: "lastActive", header: "Son Aktiflik", cell: ({ getValue }) => <span className="whitespace-nowrap">{dtTime(getValue() as string | null)}</span> },
    {
      accessorKey: "cartTotal", header: "Sepet",
      cell: ({ row }) => {
        const c = row.original;
        if (!c.cartCount) return <span className="text-muted-foreground">—</span>;
        return <span className="whitespace-nowrap tabular-nums"><Badge variant="secondary" className="mr-1">{c.cartCount} ürün</Badge>{money(c.cartTotal ?? 0)}</span>;
      },
    },
  ], [tiers]);

  const rowActions = (c: CustomerGridRow): RowAction[] => [
    { label: "Detay", onClick: () => router.push(href(c.key)) },
  ];

  return (
    <DataGrid<CustomerGridRow>
      columns={columns}
      fetcher={fetcher}
      reloadKey={reloadKey}
      onApplyFilters={apply}
      onClearFilters={clear}
      activeFilterCount={activeCount}
      filtersSlot={
        <div className="space-y-4">
          <div>
            <Label className="mb-1 block text-xs">Sipariş durumu</Label>
            <select value={f.orderState} onChange={(e) => set("orderState", e.target.value as Filters["orderState"])}
              className="h-9 w-full rounded-md border bg-background px-2 text-sm">
              <option value="">Tümü</option>
              <option value="has">Sipariş vermiş</option>
              <option value="none">Hiç sipariş vermemiş (site üyesi)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.hasCart} onChange={(e) => set("hasCart", e.target.checked)} className="size-4 accent-primary" />
            Sepetinde ürün olanlar
          </label>
          <div>
            <Label className="mb-1 block text-xs">Sipariş tarihi aralığı (bu aralıkta siparişi olanlar)</Label>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={f.orderFrom} onChange={(e) => set("orderFrom", e.target.value)} />
              <Input type="date" value={f.orderTo} onChange={(e) => set("orderTo", e.target.value)} />
            </div>
          </div>
          <div>
            <Label className="mb-1 block text-xs">Son aktiflik aralığı</Label>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={f.activeFrom} onChange={(e) => set("activeFrom", e.target.value)} />
              <Input type="date" value={f.activeTo} onChange={(e) => set("activeTo", e.target.value)} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Sepet, son aktiflik ve siparişsiz üyeler sitedeki üye hesaplarından gelir (eklenti 0.75.0 ve üzeri). Misafir alışverişlerin sepeti görünmez.
          </p>
        </div>
      }
      toolbarLeft={
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Button type="button" variant="outline" size="sm" onClick={syncNow} disabled={syncing}>
            <RefreshCw className={`size-4 ${syncing ? "animate-spin" : ""}`} /> Siteleri tara
          </Button>
          {syncedAt ? `Üye/sepet bilgisi: ${dtTime(syncedAt)}` : "Üye/sepet bilgisi henüz alınmadı"}
        </span>
      }
      getRowId={(c) => c.key}
      enableColumnToggle
      enableSortMenu
      defaultSort={[{ id: "lastOrder", desc: true }]}
      rowActions={rowActions}
      searchPlaceholder="Ad, e-posta, telefon, vergi no ara…"
    />
  );
}
