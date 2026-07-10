"use client";
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Loader2, Save, ImagePlus } from "lucide-react";
import type { SupplierProductRow, SupplierProductInput, CatalogItem } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/common/DataGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { myProducts, myPortalConfig, setMyPriceVatMode, saveMyProduct, updateMyProduct, myCatalog, addToCatalog, uploadShopImage } from "../actions";

const STATUS: Record<string, { label: string; variant: "success" | "secondary" | "destructive" | "outline" }> = {
  linked: { label: "Satışta", variant: "success" },
  pending: { label: "Beklemede", variant: "outline" },
  rejected: { label: "Reddedildi", variant: "destructive" },
};

// Türkçe binlik ayraçlı gösterim ↔ ondalık string (DB) dönüşümü.
const fmtTR = (raw: string) => {
  const cleaned = (raw ?? "").replace(/[^\d,]/g, "");
  const [int, dec] = cleaned.split(",");
  const intF = (int || "").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return dec !== undefined ? `${intF},${dec.slice(0, 2)}` : intF;
};
const toDecimal = (display: string) => (display || "").replace(/\./g, "").replace(",", ".");

type FormState = { name: string; sku: string; barcode: string; brand: string; category: string; description: string; price: string; stock: string; image: string; commit: boolean };
const EMPTY: FormState = { name: "", sku: "", barcode: "", brand: "", category: "", description: "", price: "", stock: "0", image: "", commit: false };

function CatalogPicker({ kind, value, onChange, allLabel }: { kind: "brand" | "category"; value: string; onChange: (v: string) => void; allLabel: string }) {
  const [opts, setOpts] = React.useState<CatalogItem[]>([]);
  const [adding, setAdding] = React.useState(false);
  const [nv, setNv] = React.useState("");
  const reload = React.useCallback(() => { void myCatalog(kind).then(setOpts); }, [kind]);
  React.useEffect(() => { reload(); }, [reload]);
  const add = async () => {
    if (!nv.trim()) return;
    const r = await addToCatalog(kind, nv);
    if (!r.ok || !r.value) { toast.error(r.error ?? "Eklenemedi"); return; }
    reload(); onChange(r.value); setNv(""); setAdding(false);
  };
  return (
    <div className="flex items-center gap-1">
      <div className="flex-1"><SearchSelect value={value} onChange={onChange} allLabel={allLabel} options={opts.map((o) => ({ value: o.value, label: o.value }))} /></div>
      {adding ? (
        <>
          <Input value={nv} onChange={(e) => setNv(e.target.value)} placeholder="Yeni…" className="w-28" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
          <Button type="button" size="sm" onClick={add}>Ekle</Button>
        </>
      ) : (
        <Button type="button" variant="outline" size="icon" title="Yeni ekle" onClick={() => setAdding(true)}><Plus className="size-4" /></Button>
      )}
    </div>
  );
}

export function ProductsClient() {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [cfg, setCfg] = React.useState<{ priceVatMode: string; count: number; limit: number }>({ priceVatMode: "included", count: 0, limit: 0 });
  const [open, setOpen] = React.useState(false);
  const [editId, setEditId] = React.useState<string | null>(null);
  const [f, setF] = React.useState<FormState>(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);

  const refresh = React.useCallback(() => { void myPortalConfig().then(setCfg); }, []);
  React.useEffect(() => { refresh(); }, [refresh, reloadKey]);

  const full = cfg.limit > 0 && cfg.count >= cfg.limit;
  const vatLabel = cfg.priceVatMode === "excluded" ? "KDV Hariç" : "KDV Dahil";

  const openNew = () => { setEditId(null); setF(EMPTY); setOpen(true); };
  const openEdit = (r: SupplierProductRow) => {
    setEditId(r.id);
    setF({ name: r.name, sku: r.sku ?? "", barcode: r.barcode ?? "", brand: r.brand ?? "", category: r.category ?? "",
      description: r.description ?? "", price: r.price ? fmtTR(String(r.price).replace(".", ",")) : "", stock: String(r.stock),
      image: r.images?.[0] ?? "", commit: r.supplyCommitment });
    setOpen(true);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    setUploading(true);
    const fd = new FormData(); fd.append("file", file);
    const r = await uploadShopImage(fd);
    setUploading(false);
    if (!r.ok || !r.url) { toast.error(r.error ?? "Yüklenemedi"); return; }
    setF((s) => ({ ...s, image: r.url! }));
  };

  const submit = async () => {
    if (!f.name.trim()) { toast.error("Ürün adı gerekli."); return; }
    if (!f.sku.trim()) { toast.error("SKU gerekli."); return; }
    if (!editId && !f.commit) { toast.error("Tedarik taahhüdünü onaylayın."); return; }
    setBusy(true);
    const input: SupplierProductInput = {
      name: f.name, sku: f.sku, barcode: f.barcode || null, brand: f.brand || null, category: f.category || null,
      description: f.description || null, price: f.price ? toDecimal(f.price) : null, stock: parseInt(f.stock, 10) || 0,
      images: f.image.trim() ? [f.image.trim()] : [], supplyCommitment: f.commit,
    };
    const r = editId ? await updateMyProduct(editId, input) : await saveMyProduct(input);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success(editId ? "Güncellendi." : "Ürün eklendi — beklemede.");
    setOpen(false); setReloadKey((k) => k + 1);
  };

  const columns = React.useMemo<ColumnDef<SupplierProductRow, unknown>[]>(() => [
    { accessorKey: "name", header: "Ürün", cell: ({ row }) => (
      <div className="flex items-center gap-2">
        {row.original.images?.[0] ? <img src={row.original.images[0]} alt="" className="size-8 shrink-0 rounded border object-cover" /> : <div className="size-8 shrink-0 rounded border bg-muted" />}
        <span className="font-medium">{row.original.name}</span>
      </div>
    ) },
    { accessorKey: "sku", header: "SKU", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || "—"}</span> },
    { accessorKey: "barcode", header: "Barkod", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) || "—"}</span> },
    { accessorKey: "price", header: "Fiyat", cell: ({ getValue }) => { const v = getValue() as string | null; return v ? `${fmtTR(String(v).replace(".", ","))} ₺` : "—"; } },
    { accessorKey: "stock", header: "Stok" },
    { accessorKey: "status", header: "Durum", cell: ({ getValue }) => { const s = STATUS[getValue() as string] ?? { label: String(getValue()), variant: "secondary" as const }; return <Badge variant={s.variant}>{s.label}</Badge>; } },
  ], []);

  const rowActions = (r: SupplierProductRow): RowAction[] => [{ label: "Düzenle", onClick: () => openEdit(r) }];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Ürünlerim</h1>
          <p className="text-sm text-muted-foreground">Ürünlerinizi girin; satıcı onayından sonra satışa çıkarılır.</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-sm">
            <span className="text-muted-foreground">Fiyat girişi:</span>
            <div className="w-32"><SearchSelect value={cfg.priceVatMode} onChange={(v) => { void setMyPriceVatMode((v as "included" | "excluded") || "included").then(refresh); }} options={[{ value: "included", label: "KDV Dahil" }, { value: "excluded", label: "KDV Hariç" }]} /></div>
          </div>
          <Badge variant={full ? "destructive" : "secondary"}>{cfg.count} / {cfg.limit || "∞"}</Badge>
          <Button size="sm" onClick={openNew} disabled={full} title={full ? "Ürün limitiniz dolu" : undefined}><Plus className="size-4" /> Yeni Ürün</Button>
        </div>
      </div>

      <DataGrid<SupplierProductRow> columns={columns} fetcher={(q) => myProducts(q)} getRowId={(r) => r.id} rowActions={rowActions} reloadKey={reloadKey} searchPlaceholder="Ürün / barkod ara…" />

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Ürünü Düzenle" : "Yeni Ürün"} className="max-w-lg">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Ürün Adı *</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Örn. Tükenmez Kalem" /></div>
            <div><Label>SKU *</Label><Input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} placeholder="Stok kodunuz" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Barkod</Label><Input value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value })} disabled={!!editId} placeholder="868…" /></div>
            <div><Label>Marka</Label><CatalogPicker kind="brand" value={f.brand} onChange={(v) => setF({ ...f, brand: v })} allLabel="Marka seç" /></div>
          </div>
          <div><Label>Kategori (opsiyonel)</Label><CatalogPicker kind="category" value={f.category} onChange={(v) => setF({ ...f, category: v })} allLabel="Kategori seç" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Fiyat ({vatLabel})</Label><Input value={f.price} onChange={(e) => setF({ ...f, price: fmtTR(e.target.value) })} inputMode="decimal" placeholder="0,00" /></div>
            <div><Label>Stok</Label><Input value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value.replace(/\D/g, "") })} inputMode="numeric" /></div>
          </div>
          <label className="flex items-start gap-2 rounded-md border p-2 text-sm">
            <input type="checkbox" checked={f.commit} onChange={(e) => setF({ ...f, commit: e.target.checked })} className="mt-0.5" />
            <span>Ürün satılırsa <strong>tedarik etmek zorunda olduğumu</strong> kabul ediyorum.</span>
          </label>
          <div><Label>Açıklama</Label><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} className="w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring" placeholder="Ürün açıklaması…" /></div>
          <div>
            <Label>Görsel</Label>
            <div className="flex items-center gap-3">
              {f.image ? <img src={f.image} alt="" className="size-16 rounded border object-cover" /> : <div className="flex size-16 items-center justify-center rounded border bg-muted text-muted-foreground"><ImagePlus className="size-5" /></div>}
              <label className="cursor-pointer">
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
                <span className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">{uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} {f.image ? "Değiştir" : "Yükle / Fotoğraf çek"}</span>
              </label>
            </div>
          </div>
          {editId && <p className="text-xs text-muted-foreground">Barkod değiştirilemez. Fiyat/stok güncellemeleriniz anında yansır.</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Vazgeç</Button>
            <Button onClick={submit} disabled={busy || uploading}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
