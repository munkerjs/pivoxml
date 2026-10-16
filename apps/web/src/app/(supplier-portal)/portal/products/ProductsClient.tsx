"use client";
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Loader2, Save, ImagePlus, X, ScanLine } from "lucide-react";
import type { SupplierProductRow, SupplierProductInput, SupplierProductFilter } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { myProducts, myPortalConfig, myProductFacets, setMyPriceVatMode, saveMyProduct, updateMyProduct, myCatalog, addToCatalog, uploadShopImage, lookupBarcode } from "../actions";
import { BarcodeScanner } from "./BarcodeScanner";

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

type FormState = { name: string; sku: string; barcode: string; brand: string; category: string; description: string; price: string; stock: string; delivery: string; images: string[]; commit: boolean };
const EMPTY: FormState = { name: "", sku: "", barcode: "", brand: "", category: "", description: "", price: "", stock: "0", delivery: "", images: [], commit: false };

function CatalogPicker({ kind, value, onChange, allLabel }: { kind: "brand" | "category"; value: string; onChange: (v: string) => void; allLabel: string }) {
  const [opts, setOpts] = React.useState<{ id: string; value: string }[]>([]);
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

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><span className="text-xs text-muted-foreground">{label}</span>{children}</div>;
}

type Facets = { price: { min: number; max: number }; stock: { min: number; max: number } };

export function ProductsClient() {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [cfg, setCfg] = React.useState<{ priceVatMode: string; count: number; limit: number }>({ priceVatMode: "included", count: 0, limit: 0 });
  const [open, setOpen] = React.useState(false);
  const [editId, setEditId] = React.useState<string | null>(null);
  const [f, setF] = React.useState<FormState>(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  // Filtreler
  const [facets, setFacets] = React.useState<Facets>({ price: { min: 0, max: 0 }, stock: { min: 0, max: 0 } });
  const [draft, setDraft] = React.useState<SupplierProductFilter>({});
  const [applied, setApplied] = React.useState<SupplierProductFilter>({});

  const refresh = React.useCallback(() => { void myPortalConfig().then(setCfg); void myProductFacets().then(setFacets); }, []);
  React.useEffect(() => { refresh(); }, [refresh, reloadKey]);
  React.useEffect(() => { setReloadKey((k) => k + 1); }, [applied]);

  const pMin = facets.price.min, pMax = Math.max(facets.price.max, facets.price.min + 1);
  const sMin = facets.stock.min, sMax = Math.max(facets.stock.max, facets.stock.min + 1);
  const priceVal: [number, number] = [draft.priceMin ?? pMin, draft.priceMax ?? pMax];
  const stockVal: [number, number] = [draft.stockMin ?? sMin, draft.stockMax ?? sMax];
  const activeCount = (["name", "sku", "barcode", "status", "priceMin", "priceMax", "stockMin", "stockMax"] as const).filter((k) => applied[k] != null && applied[k] !== "").length;

  const apply = () => {
    const a: SupplierProductFilter = { name: draft.name || undefined, sku: draft.sku || undefined, barcode: draft.barcode || undefined, status: draft.status || undefined };
    if (draft.priceMin != null && draft.priceMin > pMin) a.priceMin = draft.priceMin;
    if (draft.priceMax != null && draft.priceMax < pMax) a.priceMax = draft.priceMax;
    if (draft.stockMin != null && draft.stockMin > sMin) a.stockMin = draft.stockMin;
    if (draft.stockMax != null && draft.stockMax < sMax) a.stockMax = draft.stockMax;
    setApplied(a);
  };
  const clearFilters = () => { setDraft({}); setApplied({}); };

  const full = cfg.limit > 0 && cfg.count >= cfg.limit;
  const vatLabel = cfg.priceVatMode === "excluded" ? "KDV Hariç" : "KDV Dahil";

  const openNew = () => { setEditId(null); setF(EMPTY); setOpen(true); };
  const openEdit = (r: SupplierProductRow) => {
    setEditId(r.id);
    setF({ name: r.name, sku: r.sku ?? "", barcode: r.barcode ?? "", brand: r.brand ?? "", category: r.category ?? "",
      description: r.description ?? "", price: r.price ? fmtTR(String(r.price).replace(".", ",")) : "", stock: String(r.stock),
      delivery: r.deliveryDays != null ? String(r.deliveryDays) : "", images: r.images ?? [], commit: r.supplyCommitment });
    setOpen(true);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []); if (!files.length) return;
    e.target.value = "";
    setUploading(true);
    for (const file of files) {
      const fd = new FormData(); fd.append("file", file);
      const r = await uploadShopImage(fd);
      if (r.ok && r.url) setF((s) => ({ ...s, images: [...s.images, r.url!] }));
      else toast.error(r.error ?? "Yüklenemedi");
    }
    setUploading(false);
  };
  const removeImage = (i: number) => setF((s) => ({ ...s, images: s.images.filter((_, j) => j !== i) }));

  const [scanOpen, setScanOpen] = React.useState(false);
  const applyLookup = React.useCallback(async (code: string) => {
    if (!code.trim()) return;
    const hit = await lookupBarcode(code.trim());
    if (hit) {
      setF((s) => ({ ...s, name: s.name || hit.name, sku: s.sku || (hit.sku ?? ""), brand: s.brand || (hit.brand ?? ""), category: s.category || (hit.category ?? "") }));
      toast.success("Ürün sistemde bulundu — bilgiler dolduruldu.");
    }
  }, []);
  const onScan = React.useCallback((code: string) => { setScanOpen(false); setF((s) => ({ ...s, barcode: code })); void applyLookup(code); }, [applyLookup]);

  const submit = async () => {
    if (!f.name.trim()) { toast.error("Ürün adı gerekli."); return; }
    if (!f.sku.trim()) { toast.error("SKU gerekli."); return; }
    if (!f.delivery || parseInt(f.delivery, 10) < 1) { toast.error("Tahmini teslimat süresini (gün) girin."); return; }
    if (!editId && !f.commit) { toast.error("Tedarik taahhüdünü onaylayın."); return; }
    setBusy(true);
    const input: SupplierProductInput = {
      name: f.name, sku: f.sku, barcode: f.barcode || null, brand: f.brand || null, category: f.category || null,
      description: f.description || null, price: f.price ? toDecimal(f.price) : null, stock: parseInt(f.stock, 10) || 0,
      deliveryDays: parseInt(f.delivery, 10) || null, images: f.images, supplyCommitment: f.commit,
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

      <DataGrid<SupplierProductRow>
        columns={columns}
        fetcher={(q) => myProducts(q, applied)}
        getRowId={(r) => r.id}
        rowActions={rowActions}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün / SKU / barkod ara…"
        activeFilterCount={activeCount}
        onApplyFilters={apply}
        onClearFilters={clearFilters}
        filtersSlot={
          <div className="grid gap-3">
            <FilterField label="Ürün Adı"><Input value={draft.name ?? ""} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value || undefined }))} placeholder="Ara…" /></FilterField>
            <FilterField label="SKU"><Input value={draft.sku ?? ""} onChange={(e) => setDraft((d) => ({ ...d, sku: e.target.value || undefined }))} placeholder="Ara…" /></FilterField>
            <FilterField label="Barkod"><Input value={draft.barcode ?? ""} onChange={(e) => setDraft((d) => ({ ...d, barcode: e.target.value || undefined }))} placeholder="Ara…" /></FilterField>
            <FilterField label="Durum"><SearchSelect value={draft.status ?? ""} onChange={(v) => setDraft((d) => ({ ...d, status: v || undefined }))} allLabel="Tümü" options={[{ value: "pending", label: "Beklemede" }, { value: "linked", label: "Satışta" }, { value: "rejected", label: "Reddedildi" }]} /></FilterField>
            <FilterField label={`Stok: ${stockVal[0]} – ${stockVal[1]}`}>
              <RangeSlider min={sMin} max={sMax} value={stockVal} onChange={([lo, hi]) => setDraft((d) => ({ ...d, stockMin: lo, stockMax: hi }))} scale="log" />
            </FilterField>
            <FilterField label={`Fiyat: ${priceVal[0].toLocaleString("tr-TR")} – ${priceVal[1].toLocaleString("tr-TR")} ₺`}>
              <RangeSlider min={pMin} max={pMax} value={priceVal} onChange={([lo, hi]) => setDraft((d) => ({ ...d, priceMin: lo, priceMax: hi }))} scale="log" />
            </FilterField>
          </div>
        }
      />

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Ürünü Düzenle" : "Yeni Ürün"} className="w-full max-w-2xl">
        <div className="space-y-4">
          {/* Bilgiler */}
          <div className="space-y-3">
            <div><Label>Ürün Adı *</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Örn. Tükenmez Kalem" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label>SKU *</Label><Input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} placeholder="Stok kodunuz" /></div>
              <div>
                <Label>Barkod</Label>
                <div className="flex gap-1">
                  <Input value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value })} onBlur={(e) => { if (!editId) void applyLookup(e.target.value); }} disabled={!!editId} placeholder="868…" />
                  {!editId && <Button type="button" variant="outline" size="icon" title="Kamerayla tara" onClick={() => setScanOpen(true)}><ScanLine className="size-4" /></Button>}
                </div>
              </div>
            </div>
            <div><Label>Kategori (opsiyonel)</Label><CatalogPicker kind="category" value={f.category} onChange={(v) => setF({ ...f, category: v })} allLabel="Kategori seç" /></div>
            <div><Label>Marka</Label><CatalogPicker kind="brand" value={f.brand} onChange={(v) => setF({ ...f, brand: v })} allLabel="Marka seç" /></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label>Fiyat ({vatLabel})</Label><Input value={f.price} onChange={(e) => setF({ ...f, price: fmtTR(e.target.value) })} inputMode="decimal" placeholder="0,00" /></div>
              <div><Label>Stok</Label><Input value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value.replace(/\D/g, "") })} inputMode="numeric" /></div>
              <div><Label>Teslimat (gün) *</Label><Input value={f.delivery} onChange={(e) => setF({ ...f, delivery: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="Örn. 3" /></div>
            </div>
            <label className="flex items-start gap-2 rounded-md border p-2 text-sm">
              <input type="checkbox" checked={f.commit} onChange={(e) => setF({ ...f, commit: e.target.checked })} className="mt-0.5" />
              <span>Ürün satılırsa <strong>tedarik etmek zorunda olduğumu</strong> kabul ediyorum.</span>
            </label>
            <div><Label>Açıklama</Label><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} className="w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring" placeholder="Ürün açıklaması…" /></div>
          </div>

          {/* Görseller (çoklu) — en altta */}
          <div>
            <Label>Görseller {f.images.length > 0 && <span className="text-muted-foreground">({f.images.length})</span>}</Label>
            <div className="mt-1 grid grid-cols-4 gap-2 sm:grid-cols-6">
              {f.images.map((src, i) => (
                <div key={i} className="group relative aspect-square overflow-hidden rounded border">
                  <img src={src} alt="" className="size-full object-cover" />
                  {i === 0 && <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">Kapak</span>}
                  <button type="button" onClick={() => removeImage(i)} className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white opacity-0 transition-opacity group-hover:opacity-100"><X className="size-3.5" /></button>
                </div>
              ))}
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded border border-dashed text-muted-foreground hover:bg-accent">
                <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={onFile} />
                {uploading ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                <span className="text-[11px]">Ekle / Çek</span>
              </label>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">İlk görsel kapak olur. Telefondan çekebilirsiniz.</p>
          </div>
        </div>

        {editId && <p className="mt-3 text-xs text-muted-foreground">Barkod değiştirilemez. Fiyat/stok güncellemeleriniz anında yansır.</p>}
        <div className="mt-4 flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Vazgeç</Button>
          <Button onClick={submit} disabled={busy || uploading}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Kaydet</Button>
        </div>
      </Modal>

      <BarcodeScanner open={scanOpen} onClose={() => setScanOpen(false)} onScan={onScan} />
    </div>
  );
}
