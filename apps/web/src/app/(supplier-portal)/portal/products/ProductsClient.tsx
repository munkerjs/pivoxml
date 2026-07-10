"use client";
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Loader2, Pencil } from "lucide-react";
import type { SupplierProductRow, SupplierProductInput } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { myProducts, myLimits, saveMyProduct, updateMyProduct } from "../actions";

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  linked: { label: "Yayında", variant: "success" },
  pending: { label: "Onay Bekliyor", variant: "outline" },
  rejected: { label: "Reddedildi", variant: "destructive" },
};

type FormState = { name: string; barcode: string; brand: string; category: string; price: string; stock: string; image: string };
const EMPTY: FormState = { name: "", barcode: "", brand: "", category: "", price: "", stock: "0", image: "" };

export function ProductsClient() {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [limits, setLimits] = React.useState<{ count: number; limit: number }>({ count: 0, limit: 0 });
  const [open, setOpen] = React.useState(false);
  const [editId, setEditId] = React.useState<string | null>(null);
  const [f, setF] = React.useState<FormState>(EMPTY);
  const [busy, setBusy] = React.useState(false);

  const refreshLimits = React.useCallback(() => { void myLimits().then(setLimits); }, []);
  React.useEffect(() => { refreshLimits(); }, [refreshLimits, reloadKey]);

  const full = limits.limit > 0 && limits.count >= limits.limit;

  const openNew = () => { setEditId(null); setF(EMPTY); setOpen(true); };
  const openEdit = (r: SupplierProductRow) => {
    setEditId(r.id);
    setF({ name: r.name, barcode: r.barcode ?? "", brand: r.brand ?? "", category: r.category ?? "",
      price: r.price ?? "", stock: String(r.stock), image: r.images?.[0] ?? "" });
    setOpen(true);
  };

  const submit = async () => {
    if (!f.name.trim()) { toast.error("Ürün adı gerekli."); return; }
    setBusy(true);
    const input: SupplierProductInput = {
      name: f.name, barcode: f.barcode || null, brand: f.brand || null, category: f.category || null,
      price: f.price || null, stock: parseInt(f.stock, 10) || 0, images: f.image.trim() ? [f.image.trim()] : [],
    };
    const r = editId ? await updateMyProduct(editId, input) : await saveMyProduct(input);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    if (!editId && "matched" in r) {
      toast.success(r.matched ? "Ürün katalogla eşleşti ve yayına alındı." : "Ürün eklendi, onay bekliyor.");
    } else toast.success("Kaydedildi.");
    setOpen(false); setReloadKey((k) => k + 1);
  };

  const columns = React.useMemo<ColumnDef<SupplierProductRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün", cell: ({ row }) => (
      <div className="flex items-center gap-2">
        {row.original.images?.[0]
          ? <img src={row.original.images[0]} alt="" className="size-8 shrink-0 rounded border object-cover" />
          : <div className="size-8 shrink-0 rounded border bg-muted" />}
        <span className="font-medium">{row.original.name}</span>
      </div>
    ) },
    { accessorKey: "barcode", header: "Barkod", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || "—"}</span> },
    { accessorKey: "price", header: "Fiyat", cell: ({ getValue }) => { const v = getValue() as string | null; return v ? `${v} ₺` : "—"; } },
    { accessorKey: "stock", header: "Stok" },
    { accessorKey: "status", header: "Durum", cell: ({ getValue }) => { const s = STATUS[getValue() as string] ?? { label: String(getValue()), variant: "secondary" as const }; return <Badge variant={s.variant}>{s.label}</Badge>; } },
  ], []);

  const rowActions = (r: SupplierProductRow): RowAction[] => [
    { label: "Düzenle", onClick: () => openEdit(r) },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Ürünlerim</h1>
          <p className="text-sm text-muted-foreground">
            Ürün ekleyin; sistemimizdeki bir ürünle barkodu eşleşirse otomatik yayına girer, yeni ürünler onaya düşer.
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Badge variant={full ? "destructive" : "secondary"}>{limits.count} / {limits.limit || "∞"} ürün</Badge>
          <Button size="sm" onClick={openNew} disabled={full} title={full ? "Ürün limitiniz dolu" : undefined}>
            <Plus className="size-4" /> Yeni Ürün
          </Button>
        </div>
      </div>

      <DataGrid<SupplierProductRow>
        columns={columns}
        fetcher={(q) => myProducts(q)}
        getRowId={(r) => r.id}
        rowActions={rowActions}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün / barkod ara…"
      />

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Ürünü Düzenle" : "Yeni Ürün"} className="max-w-lg">
        <div className="space-y-3">
          <div><Label>Ürün Adı *</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Örn. Tükenmez Kalem Mavi" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Barkod</Label><Input value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value })} disabled={!!editId} placeholder="868..." /></div>
            <div><Label>Marka</Label><Input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} /></div>
          </div>
          <div><Label>Kategori</Label><Input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="Örn. Kırtasiye" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Fiyatınız (₺)</Label><Input value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} inputMode="decimal" placeholder="0,00" /></div>
            <div><Label>Stok</Label><Input value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} inputMode="numeric" /></div>
          </div>
          <div><Label>Görsel URL</Label><Input value={f.image} onChange={(e) => setF({ ...f, image: e.target.value })} placeholder="https://…" /></div>
          {editId && <p className="text-xs text-muted-foreground">Barkod değiştirilemez. Fiyat/stok güncellemeleriniz anında yansır.</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Vazgeç</Button>
            <Button onClick={submit} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Pencil className="size-4" />} Kaydet</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
