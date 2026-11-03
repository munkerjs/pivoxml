"use client";
// Site detayı > Ürünler: sitedeki ürünler (Woo REST; SmartStore'da yalnız bizim yayınladıklarımız). Liste önbellekten
// gelir (sayfa/arama/filtre varyantı başına) — "Son güncelleme" damgası + "Yenile" canlı çeker.
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/Common/DataGrid";
import { updateSiteProduct, getProductMargins, getProductMscMap, fetchPoolCosts, type WooProduct } from "./actions";
import { fetchCachedProductsPage, getCachedStoreCurrency } from "./siteCacheActions";
import type { WooCat } from "./taxonomyActions";
import { CacheStamp, useCachedSiteList, useSiteCacheVersion } from "./SiteCacheContext";

const sel = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";
const money = (v: string) => { const n = parseFloat(v); return isNaN(n) ? "—" : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const marginFmt = (m?: { marginType: string; marginValue: string | null }) => {
  if (!m || m.marginValue == null) return "—";
  const n = parseFloat(m.marginValue); if (isNaN(n)) return "—";
  const v = n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return m.marginType === "percent" ? `%${v}` : m.marginType === "multiplier" ? `×${v}` : `+${v}`;
};
type PFilters = { sku: string; status: string; stockStatus: string; minPrice: string; maxPrice: string };
const P_NF: PFilters = { sku: "", status: "", stockStatus: "", minPrice: "", maxPrice: "" };

export function ProductsTab({ channelId, storeUrl, freeShipThreshold, isWoo }: { channelId: string; storeUrl: string; freeShipThreshold: number; isWoo: boolean }) {
  const [edit, setEdit] = React.useState<WooProduct | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [filters, setFilters] = React.useState<PFilters>(P_NF);
  const [df, setDf] = React.useState<PFilters>(P_NF);
  const router = useRouter();
  const [cur, setCur] = React.useState<{ code: string; symbol: string }>({ code: "", symbol: "" });
  const [margins, setMargins] = React.useState<Record<number, { marginType: string; marginValue: string | null }>>({});
  const [mscMap, setMscMap] = React.useState<Record<number, string>>({});
  const { rows: cats } = useCachedSiteList(channelId, "categories", { enabled: isWoo, silent: true });
  // Havuz maliyeti (SKU→net maliyet): görünen sayfanın SKU'ları havuzla eşleştirilir → Maliyet/Kâr/Marj kolonları.
  const [pool, setPool] = React.useState<Record<string, { costTry: number | null; feedName: string | null }>>({});
  const [stamp, setStamp] = React.useState<{ at?: number; cached?: boolean }>({});
  const [refreshing, setRefreshing] = React.useState(false);
  const freshRef = React.useRef(false);
  const version = useSiteCacheVersion();
  const firstVersion = React.useRef(version);
  React.useEffect(() => {
    if (isWoo) getCachedStoreCurrency(channelId).then(setCur).catch(() => {});
    getProductMargins(channelId).then(setMargins).catch(() => {});
    getProductMscMap(channelId).then(setMscMap).catch(() => {});
  }, [channelId, isWoo]);
  // "Güncelle" bitti → önbellek taze; görünen sayfayı yeniden oku (ilk render'da değil).
  React.useEffect(() => {
    if (version === firstVersion.current) return;
    setReloadKey((k) => k + 1);
    if (isWoo) getCachedStoreCurrency(channelId).then(setCur).catch(() => {});
  }, [version, channelId, isWoo]);
  // Bizden yayınlanmışsa MSC detayına git; değilse WooCommerce düzenle popup'ı.
  const openProduct = (p: WooProduct) => { const mscId = mscMap[p.id]; if (mscId) router.push(`/msc/${mscId}`); else setEdit(p); };
  const priceFmt = (v: string) => { const s = money(v); return s === "—" ? s : (cur.symbol ? `${s} ${cur.symbol}` : cur.code ? `${s} ${cur.code}` : s); };
  const adminBase = (storeUrl || "").replace(/\/+$/, "");

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const fresh = freshRef.current; freshRef.current = false;
    try {
      const r = await fetchCachedProductsPage(channelId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined, sort: q.sorting[0] }, filters, fresh);
      if (!r.ok) { toast.error(r.error ?? "Yüklenemedi"); return { rows: [], total: 0 }; }
      setStamp({ at: r.fetchedAt, cached: r.cached });
      const rows = r.rows ?? [];
      // Sayfadaki SKU'ları havuzla eşleştir (yerel DB — siteye ekstra istek yok).
      const skus = [...new Set(rows.map((p) => p.sku).filter(Boolean))];
      if (skus.length) fetchPoolCosts(skus).then((m) => setPool((prev) => ({ ...prev, ...m }))).catch(() => {});
      return { rows, total: r.total ?? 0 };
    } finally { if (fresh) setRefreshing(false); }
  }, [channelId, filters]);
  const refreshNow = () => { freshRef.current = true; setRefreshing(true); setReloadKey((k) => k + 1); };

  const columns = React.useMemo<ColumnDef<WooProduct, unknown>[]>(() => [
    { id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => { const img = row.original.image; /* eslint-disable-next-line @next/next/no-img-element */ return img ? <img src={img} alt="" className="size-10 rounded object-cover" /> : <div className="size-10 rounded bg-muted" />; } },
    { accessorKey: "name", header: "Ürün", cell: ({ row }) => <button type="button" className="block max-w-[240px] truncate text-left font-medium text-primary hover:underline" onClick={() => openProduct(row.original)} title={mscMap[row.original.id] ? "Bizden yayınlandı — MSC detayı" : "WooCommerce'de düzenle"}>{row.original.name || "—"}</button> },
    { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku || "—"}</span> },
    { accessorKey: "price", header: "Fiyat", cell: ({ row }) => {
      const price = Number(row.original.regularPrice || row.original.price);
      const free = freeShipThreshold > 0 && isFinite(price) && price >= freeShipThreshold;
      return (
        <div className="flex flex-col gap-0.5">
          <span className="tabular-nums whitespace-nowrap">{priceFmt(row.original.regularPrice || row.original.price)}</span>
          {free && <Badge variant="success" className="w-fit gap-1 px-1.5 py-0 text-[10px]" title={`≥ ${freeShipThreshold.toLocaleString("tr-TR")} ₺ → ücretsiz kargo`}>Ücretsiz Kargo</Badge>}
        </div>
      );
    } },
    { id: "cost", header: "Maliyet", enableSorting: false, cell: ({ row }) => {
      const m = row.original.sku ? pool[row.original.sku] : undefined;
      if (!m || m.costTry == null) return <span className="text-muted-foreground text-xs">havuzda yok</span>;
      return <span className="tabular-nums whitespace-nowrap" title={m.feedName ?? undefined}>₺{m.costTry.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</span>;
    } },
    { id: "profit", header: "Kâr", enableSorting: false, cell: ({ row }) => {
      const m = row.original.sku ? pool[row.original.sku] : undefined;
      const price = Number(row.original.regularPrice || row.original.price);
      if (!m || m.costTry == null || !isFinite(price) || price <= 0) return <span className="text-muted-foreground">—</span>;
      const k = price - m.costTry;
      return <span className={`tabular-nums font-semibold whitespace-nowrap ${k < 0 ? "text-destructive" : Math.abs(k) < 0.01 ? "text-amber-600" : "text-emerald-600"}`}>{k > 0 ? "+" : ""}₺{k.toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</span>;
    } },
    { id: "curMargin", header: "Marj", enableSorting: false, cell: ({ row }) => {
      const m = row.original.sku ? pool[row.original.sku] : undefined;
      const price = Number(row.original.regularPrice || row.original.price);
      if (!m || m.costTry == null || m.costTry <= 0 || !isFinite(price) || price <= 0) return <span className="text-muted-foreground">—</span>;
      const pctv = ((price - m.costTry) / m.costTry) * 100;
      return <span className={`tabular-nums font-semibold ${pctv < 0 ? "text-destructive" : pctv < 10 ? "text-amber-600" : "text-emerald-600"}`}>%{pctv.toFixed(1)}</span>;
    } },
    { id: "margin", header: "Hedef Marj", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-emerald-600">{marginFmt(margins[row.original.id])}</span> },
    { id: "sales", header: "Satış", cell: ({ row }) => <span className="tabular-nums" title="Bugüne kadar satış adedi">{row.original.totalSales || 0}</span> },
    { id: "stock", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums">{row.original.stock ?? <span className="text-muted-foreground">{row.original.stockStatus === "instock" ? "Var" : "Yok"}</span>}</span> },
    { id: "status", header: "Durum", enableSorting: false, cell: ({ row }) => row.original.status === "publish" ? <Badge variant="success">Yayında</Badge> : <Badge variant="secondary">{row.original.status}</Badge> },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [adminBase, margins, cur, mscMap, pool, freeShipThreshold]);

  const rowActions = (p: WooProduct): RowAction[] => [
    { label: mscMap[p.id] ? "Ürün Detayı (bizde)" : "Düzenle", onClick: () => openProduct(p) },
    ...(p.permalink ? [{ label: "Sitede Gör", onClick: () => window.open(p.permalink, "_blank", "noopener") }] : []),
    ...(adminBase && isWoo ? [{ label: "WordPress'te Düzenle", onClick: () => window.open(`${adminBase}/wp-admin/post.php?post=${p.id}&action=edit`, "_blank", "noopener") }] : []),
  ];

  const filtersSlot = (
    <div className="space-y-3">
      <div className="space-y-1.5"><Label>SKU</Label><Input value={df.sku} onChange={(e) => setDf((f) => ({ ...f, sku: e.target.value }))} /></div>
      <div className="space-y-1.5"><Label>Durum</Label><SearchSelect value={df.status} onChange={(v) => setDf((f) => ({ ...f, status: v }))} options={[{ value: "publish", label: "Yayında" }, { value: "draft", label: "Taslak" }, { value: "pending", label: "Beklemede" }, { value: "private", label: "Gizli" }]} /></div>
      <div className="space-y-1.5"><Label>Stok Durumu</Label><SearchSelect value={df.stockStatus} onChange={(v) => setDf((f) => ({ ...f, stockStatus: v }))} options={[{ value: "instock", label: "Stokta" }, { value: "outofstock", label: "Tükendi" }, { value: "onbackorder", label: "Ön sipariş" }]} /></div>
      <div className="space-y-1.5"><Label>Fiyat Aralığı</Label><div className="flex items-center gap-2"><Input type="number" placeholder="min" value={df.minPrice} onChange={(e) => setDf((f) => ({ ...f, minPrice: e.target.value }))} /><span className="text-muted-foreground">–</span><Input type="number" placeholder="max" value={df.maxPrice} onChange={(e) => setDf((f) => ({ ...f, maxPrice: e.target.value }))} /></div></div>
    </div>
  );
  const activeCount = Object.values(filters).filter((v) => v !== "").length;

  return (
    <div className="space-y-3">
      <DataGrid<WooProduct> columns={columns} fetcher={fetcher} getRowId={(p) => String(p.id)} searchPlaceholder="Üründe ara…" rowActions={rowActions}
        toolbarLeft={<CacheStamp at={stamp.at} cached={stamp.cached} refreshing={refreshing} onRefresh={refreshNow} />}
        filtersSlot={filtersSlot} onApplyFilters={() => { setFilters(df); setReloadKey((k) => k + 1); }} onClearFilters={() => { setDf(P_NF); setFilters(P_NF); setReloadKey((k) => k + 1); }}
        activeFilterCount={activeCount} reloadKey={reloadKey} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Ürünü Düzenle (WooCommerce)" className="max-w-lg">
        {edit && <EditProduct channelId={channelId} product={edit} cats={cats} onDone={() => { setEdit(null); setReloadKey((k) => k + 1); }} />}
      </Modal>
    </div>
  );
}

function EditProduct({ channelId, product, cats, onDone }: { channelId: string; product: WooProduct; cats: WooCat[]; onDone: () => void }) {
  const [name, setName] = React.useState(product.name);
  const [price, setPrice] = React.useState(product.regularPrice || product.price);
  const [sale, setSale] = React.useState(product.salePrice || "");
  const [stock, setStock] = React.useState(product.stock == null ? "" : String(product.stock));
  const [status, setStatus] = React.useState(product.status);
  const [catIds, setCatIds] = React.useState<number[]>(product.categoryIds);
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const r = await updateSiteProduct(channelId, product.id, {
      name, regular_price: price, sale_price: sale.trim(), status,
      stock_quantity: stock.trim() === "" ? undefined : Number(stock),
      categoryIds: catIds,
    });
    setSaving(false);
    if (r.ok) { toast.success("Ürün güncellendi"); onDone(); } else toast.error(r.error ?? "Güncellenemedi");
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5"><Label>Ürün Adı</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="grid grid-cols-3 gap-4">
        <div className="space-y-1.5"><Label>Fiyat</Label><Input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>İndirimli Fiyat</Label><Input type="number" step="0.01" value={sale} onChange={(e) => setSale(e.target.value)} placeholder="İndirim yoksa boş" /></div>
        <div className="space-y-1.5"><Label>Stok</Label><Input type="number" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Boş = yönetilmiyor" /></div>
      </div>
      <div className="space-y-1.5"><Label>Kategoriler</Label><MultiSelect name="prodCats" options={cats.map((c) => ({ key: String(c.id), label: c.name }))} defaultValue={catIds.map(String)} placeholder="Kategori seç…" onChange={(v) => setCatIds(v.map(Number))} /></div>
      <div className="space-y-1.5"><Label>Durum</Label>
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="publish">Yayında</option><option value="draft">Taslak</option><option value="pending">Beklemede</option><option value="private">Gizli</option>
        </select>
      </div>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button variant="outline" onClick={onDone}>Vazgeç</Button>
        <Button disabled={saving} onClick={save}>{saving ? "Kaydediliyor…" : "Kaydet"}</Button>
      </div>
    </div>
  );
}
