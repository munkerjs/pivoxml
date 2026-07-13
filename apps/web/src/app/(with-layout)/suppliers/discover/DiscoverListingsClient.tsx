"use client";
import React from "react";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Loader2, Plus, Search, Compass, Store } from "lucide-react";
import type { DiscoverListingRow, MscDiscoverHit } from "@velocity/db";
import { DataGrid, type RowAction } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { fetchDiscoverListingsPage, searchMscAction, mscBaseAction, publishAction, removeListingAction } from "./actions";

const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function DiscoverListingsClient() {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  // filtre: sadece stokta
  const [onlyInStock, setOnlyInStock] = React.useState(false);
  const [applied, setApplied] = React.useState({ onlyInStock: false });
  const appliedRef = React.useRef(applied);
  appliedRef.current = applied;

  // yayınlama formu
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<MscDiscoverHit[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [hasMore, setHasMore] = React.useState(false);
  const offsetRef = React.useRef(0);
  const qRef = React.useRef("");
  const [picked, setPicked] = React.useState<{ id: string; name: string; basePrice: number } | null>(null);
  const [markup, setMarkup] = React.useState("20");
  const [stock, setStock] = React.useState("0");
  const [delivery, setDelivery] = React.useState("3");

  const fetcher = React.useCallback(
    (query: { pageIndex: number; pageSize: number; sorting: { id: string; desc: boolean }[]; globalFilter: string }) =>
      fetchDiscoverListingsPage({ ...query, onlyInStock: appliedRef.current.onlyInStock }),
    [],
  );

  const reload = () => setReloadKey((k) => k + 1);
  const applyFilters = () => { setApplied({ onlyInStock }); reload(); };
  const clearFilters = () => { setOnlyInStock(false); setApplied({ onlyInStock: false }); reload(); };

  const SEARCH_PAGE = 20;
  // ilk sayfayı yükle (boş sorgu = tüm ürünler); sorgu değişince baştan
  const loadFirst = React.useCallback(async (term: string) => {
    qRef.current = term; offsetRef.current = 0;
    setSearching(true);
    const rows = await searchMscAction(term, 0);
    setResults(rows); offsetRef.current = rows.length; setHasMore(rows.length === SEARCH_PAGE); setSearching(false);
  }, []);
  const loadMore = React.useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    const rows = await searchMscAction(qRef.current, offsetRef.current);
    setResults((prev) => [...prev, ...rows]); offsetRef.current += rows.length; setHasMore(rows.length === SEARCH_PAGE); setLoadingMore(false);
  }, [loadingMore, hasMore]);

  // modal açılınca + sorgu değişince (debounce); seçiliyken arama yapma
  React.useEffect(() => {
    if (!open || picked) return;
    const h = setTimeout(() => { void loadFirst(q.trim()); }, 200);
    return () => clearTimeout(h);
  }, [q, open, picked, loadFirst]);

  const onResultsScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) void loadMore();
  };

  const pick = async (id: string) => {
    const b = await mscBaseAction(id);
    if (b) { setPicked({ id, name: b.name, basePrice: b.basePrice }); setResults([]); setQ(b.name); }
  };
  const openNew = () => { setPicked(null); setQ(""); setResults([]); setHasMore(false); setMarkup("20"); setStock("0"); setDelivery("3"); setOpen(true); };
  const clearPick = () => { setPicked(null); setQ(""); setResults([]); };

  const preview = picked ? picked.basePrice * (1 + (parseFloat(markup) || 0) / 100) : 0;

  const publish = async () => {
    if (!picked) { toast.error("Ürün seçin."); return; }
    if (!delivery || parseInt(delivery, 10) < 1) { toast.error("Tahmini teslimat süresini (gün) girin."); return; }
    setBusy("publish");
    const r = await publishAction(picked.id, parseFloat(markup) || 0, parseInt(stock, 10) || 0, parseInt(delivery, 10) || null);
    setBusy(null);
    if (!r.ok) { toast.error(r.error ?? "İşlem başarısız"); return; }
    toast.success(`Keşfet'e eklendi — ${money(r.price ?? preview)} ₺`);
    setOpen(false); reload();
  };

  const remove = async (r: DiscoverListingRow) => {
    if (!(await confirmDialog({ text: `${r.name} Keşfet'ten kaldırılsın mı?`, danger: true, confirmText: "Evet, kaldır" }))) return;
    const res = await removeListingAction(r.id);
    if (!res.ok) { toast.error(res.error ?? "İşlem başarısız"); return; }
    toast.success("Kaldırıldı"); reload();
  };

  const columns = React.useMemo<ColumnDef<DiscoverListingRow, unknown>[]>(() => [
    {
      accessorKey: "name", header: "Ürün", cell: ({ row }) => (
        <div className="flex items-center gap-2">
          {row.original.images?.[0]
            ? <img src={row.original.images[0]} alt="" className="size-9 shrink-0 rounded border bg-white object-contain p-0.5" />
            : <div className="flex size-9 shrink-0 items-center justify-center rounded border bg-muted text-muted-foreground"><Store className="size-4" /></div>}
          <div className="min-w-0"><div className="truncate font-medium">{row.original.name}</div>{row.original.brand && <div className="truncate text-xs text-muted-foreground">{row.original.brand}</div>}</div>
        </div>
      ),
    },
    { accessorKey: "barcode", header: "Barkod", cell: ({ getValue }) => <span className="font-mono text-xs">{(getValue() as string) ?? "—"}</span> },
    { accessorKey: "markupPct", header: "Kâr %", cell: ({ getValue }) => `%${getValue()}` },
    { accessorKey: "price", header: "Keşfet Fiyatı", cell: ({ getValue }) => <span className="font-semibold">{money(parseFloat(getValue() as string))} ₺</span> },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => { const s = getValue() as number; return <Badge variant={s > 0 ? "secondary" : "destructive"}>{s}</Badge>; } },
    { accessorKey: "deliveryDays", header: "Teslimat", cell: ({ getValue }) => (getValue() == null ? "—" : `${getValue()} gün`) },
  ], []);

  const rowActions = (r: DiscoverListingRow): RowAction[] => [
    { label: "Keşfet'ten kaldır", danger: true, onClick: () => remove(r) },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Kendi yayınlanmış ürünlerinizi Keşfet&apos;e koyun — Keşfet&apos;e özel kâr marjı + stok. Dükkânlar bunları &quot;Platform&quot; olarak görüp sipariş verir; siz karşılarsınız.</p>
        <Button size="sm" className="ml-auto" onClick={openNew}><Plus className="size-4" /> Ürün Ekle</Button>
      </div>

      <DataGrid<DiscoverListingRow>
        columns={columns}
        fetcher={fetcher}
        getRowId={(r) => r.id}
        enableColumnToggle
        enableSortMenu
        defaultSort={[{ id: "name", desc: false }]}
        rowActions={rowActions}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün / barkod / marka ara…"
        onApplyFilters={applyFilters}
        onClearFilters={clearFilters}
        activeFilterCount={applied.onlyInStock ? 1 : 0}
        filtersSlot={
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyInStock} onChange={(e) => setOnlyInStock(e.target.checked)} className="size-4 rounded border-input accent-primary" />
            Sadece stokta olanlar
          </label>
        }
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Keşfet'e Ürün Ekle" className="max-w-lg">
        <div className="space-y-3">
          <div>
            <Label>Ürün seç (aramak için yazın ya da listeden seçin)</Label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => { setQ(e.target.value); if (picked) setPicked(null); }} placeholder="Ad / SKU / barkod ara…" className="pl-8" autoFocus />
              {searching && <Loader2 className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
            </div>
            {!picked && (
              <div onScroll={onResultsScroll} className="mt-1 max-h-80 overflow-auto rounded-md border">
                {results.map((m) => (
                  <button key={m.id} type="button" onClick={() => pick(m.id)} className="flex w-full items-center gap-2.5 border-b px-2.5 py-2 text-left last:border-0 hover:bg-accent">
                    {m.image
                      ? <img src={m.image} alt="" className="size-10 shrink-0 rounded border bg-white object-contain p-0.5" />
                      : <div className="flex size-10 shrink-0 items-center justify-center rounded border bg-muted text-muted-foreground"><Store className="size-4" /></div>}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{m.name}</div>
                      <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        {m.sku && <span className="font-mono">SKU: {m.sku}</span>}
                        {m.barcode && <span className="font-mono">Barkod: {m.barcode}</span>}
                        {m.brand && <span>{m.brand}</span>}
                      </div>
                    </div>
                  </button>
                ))}
                {loadingMore && <div className="flex items-center justify-center py-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /></div>}
                {!searching && results.length === 0 && <p className="px-2.5 py-6 text-center text-xs text-muted-foreground">Ürün bulunamadı.</p>}
                {!loadingMore && !hasMore && results.length > 0 && <p className="py-2 text-center text-[11px] text-muted-foreground">Tüm ürünler listelendi.</p>}
              </div>
            )}
          </div>

          {picked && (
            <>
              <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 p-2 text-sm">
                <div><strong>{picked.name}</strong><div className="text-muted-foreground">Nihai satış fiyatı (KDV dahil): {money(picked.basePrice)} ₺</div></div>
                <Button variant="ghost" size="sm" onClick={clearPick}>Değiştir</Button>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div><Label>Kâr Marjı (%)</Label><Input value={markup} onChange={(e) => setMarkup(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" /></div>
                <div><Label>Keşfet Stok</Label><Input value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></div>
                <div><Label>Teslimat (gün) *</Label><Input value={delivery} onChange={(e) => setDelivery(e.target.value.replace(/\D/g, ""))} inputMode="numeric" /></div>
              </div>
              <div className="flex items-center justify-between rounded-md border p-2 text-sm">
                <span className="text-muted-foreground">Keşfet satış fiyatı (KDV dahil)</span>
                <span className="font-semibold">{money(preview)} ₺</span>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setOpen(false)}>Vazgeç</Button>
            <Button onClick={publish} disabled={!picked || busy === "publish"}>{busy === "publish" ? <Loader2 className="size-4 animate-spin" /> : <Compass className="size-4" />} Keşfet&apos;e Ekle</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
