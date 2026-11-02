"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowUpDown, Check, Info, Percent, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PoolProductRow, PoolProductFilters, PoolFacets, FeedProductTabCounts, ProductView } from "@velocity/db";
import { DataGrid, type DataGridQuery, type RowAction } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { notifyPendingChanged, POOL_CHANGED_EVENT } from "@/lib/pendingBadge";
import { toast } from "sonner";
import { fmtPrice, fmtVat, currencySymbol, timeAgo } from "@/lib/feeds/format";
import { fetchPoolProductsPage, fetchPoolCategoryCounts } from "./actions";
import { CategoryFilterField } from "@/components/Common/CategoryTreePicker";
import { bulkConvertToMsc } from "./mscActions";
import { MscModal } from "./MscModal";
import { ChannelSyncFeed } from "./ChannelSyncFeed";

interface Draft {
  name: string; supplierId: string; feedId: string; sourceType: string; brand: string; category: string; categoryPath: string; noImages: boolean;
  sku: string; gtin: string; mpn: string; priceMin: string; priceMax: string; vat: string;
  stockMin: string; stockMax: string; currency: string; minOrder: string; stockUnit: string; status: string;
  removedFrom: string; removedTo: string; createdFrom: string; createdTo: string; priceChange: string;
  // Hazır Filtreler (Yayınlanan Ürünler ile aynı) + iskonto tanımlı.
  noBrand: boolean; noCategory: boolean; noBarcode: boolean; noSku: boolean; noPrice: boolean; noStock: boolean; hasDiscount: boolean;
}
const EMPTY: Draft = {
  name: "", supplierId: "", feedId: "", sourceType: "", brand: "", category: "", categoryPath: "", noImages: false, sku: "", gtin: "", mpn: "",
  priceMin: "", priceMax: "", vat: "", stockMin: "", stockMax: "", currency: "", minOrder: "", stockUnit: "", status: "",
  removedFrom: "", removedTo: "", createdFrom: "", createdTo: "", priceChange: "",
  noBrand: false, noCategory: false, noBarcode: false, noSku: false, noPrice: false, noStock: false, hasDiscount: false,
};
/** Hazır Filtreler: eksik/boş veriye göre tek tıkla daraltma. */
const PRESETS: { key: keyof Draft; label: string; hint: string }[] = [
  { key: "noBrand", label: "Markası olmayanlar", hint: "Marka alanı boş" },
  { key: "noCategory", label: "Kategorisi olmayanlar", hint: "Kategori boş" },
  { key: "noBarcode", label: "Barkodu olmayanlar", hint: "Barkod (GTIN) boş" },
  { key: "noSku", label: "Stok kodu olmayanlar", hint: "SKU boş" },
  { key: "noImages", label: "Görseli olmayanlar", hint: "Hiç görseli yok" },
  { key: "noPrice", label: "Fiyatı olmayanlar", hint: "Ham fiyat 0 / boş" },
  { key: "noStock", label: "Stoğu bitenler", hint: "Stok 0 / negatif" },
  { key: "hasDiscount", label: "İskonto tanımlı", hint: "İskonto 1–5'ten en az biri > 0" },
];
const PRICE_PRESETS: [string, string, string][] = [["0–100", "", "100"], ["100–250", "100", "250"], ["250–500", "250", "500"], ["500–1.000", "500", "1000"], ["1.000 +", "1000", ""]];
const STOCK_PRESETS: [string, string][] = [["Stokta (1+)", "1"], ["10+", "10"], ["50+", "50"], ["100+", "100"]];

function toFilters(d: Draft): PoolProductFilters {
  const num = (s: string) => { if (s.trim() === "") return undefined; const value = Number(s); return Number.isFinite(value) ? value : undefined; };
  const str = (s: string) => (s.trim() === "" ? undefined : s.trim());
  return {
    name: str(d.name), supplierId: str(d.supplierId), feedId: str(d.feedId),
    sourceType: (d.sourceType as "xml" | "scraper") || undefined,
    brand: str(d.brand), category: str(d.category), categoryPath: str(d.categoryPath), noImages: d.noImages || undefined, sku: str(d.sku), gtin: str(d.gtin), mpn: str(d.mpn),
    priceMin: num(d.priceMin), priceMax: num(d.priceMax), vat: str(d.vat), stockMin: num(d.stockMin), stockMax: num(d.stockMax),
    currency: str(d.currency), minOrder: num(d.minOrder), stockUnit: str(d.stockUnit), status: (d.status as "active" | "passive") || undefined,
    removedFrom: str(d.removedFrom), removedTo: str(d.removedTo), createdFrom: str(d.createdFrom), createdTo: str(d.createdTo),
    priceChange: (d.priceChange as "drop" | "rise" | "any") || undefined,
    noBrand: d.noBrand || undefined, noCategory: d.noCategory || undefined, noBarcode: d.noBarcode || undefined, noSku: d.noSku || undefined,
    noPrice: d.noPrice || undefined, noStock: d.noStock || undefined, hasDiscount: d.hasDiscount || undefined,
  };
}

const fmtTry = (v: string | null) => (v ? `₺ ${parseFloat(v).toFixed(2)}` : "—");

export function PoolProductsGrid({ initialData, facets, counts, lockedView }: {
  initialData?: { rows: PoolProductRow[]; total: number }; facets: PoolFacets; counts: FeedProductTabCounts;
  /** Rapor modu: tab'lar gizlenir, görünüm sabitlenir ve işleme alınmışlar dâhil edilir. */
  lockedView?: ProductView;
}) {
  // "sync" ürün görünümü değil, kanal gönderim akışıdır → ProductView'e sığmaz, ayrı tutulur.
  const [tab, setTab] = useState<ProductView | "sync">(lockedView ?? "all");
  // Filtre hafızası: sayfa yenilense / detaya gidip dönülse de kaybolmasın. Anahtar GÖRÜNÜM (tab)
  // bazlı: eskiden tek anahtardı, Kaldırılanlar'da girilen (tarih vb.) filtreler Tüm Ürünler'e
  // sızıp grid'i GARANTİ BOŞ bırakıyordu. Her tab kendi filtresini hatırlar; tab değişince yeni
  // görünümün kayıtlı filtresi yüklenir (yoksa boşalır) → sızıntı imkânsız.
  // SSR-güvenli: ilk render EMPTY (hydration eşleşir), kayıtlı filtre mount SONRASI yüklenir.
  const storeKey = (v: string) => `poolgrid:filters:${lockedView ?? "main"}:${v}`;
  const readStored = (v: string): Draft => {
    if (typeof window === "undefined") return EMPTY;
    try { const s = sessionStorage.getItem(storeKey(v)); if (s) return { ...EMPTY, ...(JSON.parse(s) as Partial<Draft>) }; } catch { /* yok say */ }
    return EMPTY;
  };
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [filters, setFilters] = useState<PoolProductFilters>({});
  const [reloadKey, setReloadKey] = useState(0);
  const [hasStored, setHasStored] = useState(false);
  React.useEffect(() => {
    const stored = readStored(lockedView ?? "all");
    const f = toFilters(stored);
    if (Object.values(f).some((v) => v !== undefined)) { setDraft(stored); setFilters(f); setHasStored(true); setReloadKey((k) => k + 1); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Ayrı island (Otomatik İşleme Alma) havuzu değiştirince grid'i tazele — satırlar bayat kalmasın.
  React.useEffect(() => {
    const onPool = () => setReloadKey((k) => k + 1);
    window.addEventListener(POOL_CHANGED_EVENT, onPool);
    return () => window.removeEventListener(POOL_CHANGED_EVENT, onPool);
  }, []);
  const [mscRow, setMscRow] = useState<PoolProductRow | null>(null);
  const [gallery, setGallery] = useState<{ images: string[]; title: string } | null>(null); // görsele tıklayınca açılan lightbox
  const view: ProductView = tab === "sync" ? "all" : tab;
  const activeView = lockedView ?? view;
  const activeCount = Object.values(filters).filter((v) => v !== undefined && v !== "" && v !== false).length;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const applyDraft = (d: Draft) => {
    setDraft(d);
    setFilters(toFilters(d));
    try { sessionStorage.setItem(storeKey(tab), JSON.stringify(d)); } catch { /* yok say */ }
    setReloadKey((k) => k + 1);
  };
  const apply = () => applyDraft(draft);
  const clear = () => {
    setDraft(EMPTY); setFilters({});
    try { sessionStorage.removeItem(storeKey(tab)); } catch { /* yok say */ }
    setReloadKey((k) => k + 1);
  };
  // Tab değişince YENİ görünümün kayıtlı filtresini yükle (yoksa boşalt) → görünümler arası sızıntı yok.
  const changeView = (v: string) => {
    setTab(v as ProductView | "sync");
    const stored = readStored(v);
    setDraft(stored); setFilters(toFilters(stored));
    setReloadKey((k) => k + 1);
  };

  const columns = useMemo<ColumnDef<PoolProductRow, unknown>[]>(() => [
    {
      id: "image", header: "Görsel", enableSorting: false, cell: ({ row }) => {
        const imgs = row.original.images ?? [];
        const img = imgs[0];
        if (!img) return <div className="size-10 rounded bg-muted" />;
        return (
          <button type="button" onClick={() => setGallery({ images: imgs, title: row.original.name ?? row.original.matchValue ?? "" })} title={imgs.length > 1 ? `${imgs.length} görsel — büyütmek için tıkla` : "Görseli büyüt"} className="group relative block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img} alt="" className="size-10 rounded object-cover transition group-hover:opacity-80" />
            {imgs.length > 1 && <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground tabular-nums">{imgs.length}</span>}
          </button>
        );
      },
    },
    { accessorKey: "supplierName", header: "Tedarikçi", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "feedName", header: "Feed", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "brand", header: "Marka", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "category", header: "Kategori", cell: ({ getValue }) => { const v = getValue() as string | null; return v ? <span className="block max-w-[180px] truncate" title={v}>{v}</span> : "—"; } },
    { accessorKey: "name", header: "Ürün Adı", cell: ({ row }) => <Link href={`/feeds/${row.original.feedId}/products/${row.original.id}?from=pool`} title={row.original.name ?? undefined} className="block max-w-[220px] truncate font-medium text-foreground hover:underline">{row.original.name ?? row.original.matchValue}</Link> },
    { accessorKey: "sku", header: "Stok Kodu", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "price", header: "Ham Fiyat", cell: ({ row }) => fmtPrice(row.original.price, row.original.currency) },
    { accessorKey: "priceConverted", header: "Dönüştürülmüş (₺)", cell: ({ row }) => fmtTry(row.original.priceConverted) },
    { accessorKey: "vat", header: "KDV", cell: ({ row }) => fmtVat(row.original.vat) },
    { accessorKey: "stock", header: "Stok", cell: ({ getValue }) => (getValue() as number) ?? 0 },
    { accessorKey: "stockUnit", header: "Stok Birimi", cell: ({ getValue }) => (getValue() as string) ?? "—" },
    { accessorKey: "minOrder", header: "Min Sip.", cell: ({ getValue }) => (getValue() as number) ?? "—" },
    { accessorKey: "status", header: "Durum", cell: ({ row }) => row.original.removedAt ? <Badge variant="destructive">Kaldırıldı</Badge> : row.original.status ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge> },
    { accessorKey: "updatedAt", header: "Son Güncelleme", cell: ({ row }) => <span className="text-muted-foreground">{timeAgo(row.original.updatedAt)}</span> },
    { accessorKey: "createdAt", header: "Eklenme", cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground" title={new Date(row.original.createdAt).toLocaleString("tr-TR")}>{timeAgo(row.original.createdAt)}</span> },
    { accessorKey: "removedAt", header: "Kaldırılma", cell: ({ row }) => row.original.removedAt ? <span className="whitespace-nowrap text-destructive" title={new Date(row.original.removedAt).toLocaleString("tr-TR")}>{timeAgo(row.original.removedAt)}</span> : <span className="text-muted-foreground">—</span> },
    ...(([1, 2, 3, 4, 5] as const).map((n) => ({
      accessorKey: `discount${n}`, header: `İskonto ${n}`,
      cell: ({ getValue }) => { const v = getValue() as string | null; return v != null && v !== "" ? `%${parseFloat(v)}` : "—"; },
    })) as ColumnDef<PoolProductRow, unknown>[]),
  ], []);

  // Varsayılan gizli sütunlar: iskontolar + Kategori (kullanıcı sütun menüsünden açabilir).
  const hiddenDiscounts = { discount1: false, discount2: false, discount3: false, discount4: false, discount5: false, category: false };

  const rowActions = (row: PoolProductRow): RowAction[] => [
    { label: "İşleme Al", onClick: () => setMscRow(row) },
  ];

  const opts = (arr: string[]) => arr.map((v) => ({ value: v, label: v }));
  // Feed listesi seçili tedarikçiye göre süzülür (tedarikçi yoksa hepsi).
  const feedOpts = facets.feeds.filter((f) => !draft.supplierId || f.supplierId === draft.supplierId).map((f) => ({ value: f.id, label: f.name }));
  // Fiyat aralığı slider'ı için sınırlar + mevcut seçim (boş = sınır).
  const pb = facets.priceBounds ?? { min: 0, max: 0 };
  const pLo = draft.priceMin.trim() === "" ? pb.min : Number(draft.priceMin);
  const pHi = draft.priceMax.trim() === "" ? pb.max : Number(draft.priceMax);
  const onPriceSlide = ([lo, hi]: [number, number]) => setDraft((d) => ({
    ...d,
    priceMin: lo <= pb.min ? "" : String(lo),
    priceMax: hi >= pb.max ? "" : String(hi),
  }));

  // "Sütunlar" yanındaki hızlı filtreler (Yayınlanan Ürünler ile aynı): tekrar basınca kalkar.
  const quick = (patch: Partial<Draft>, resetPage: () => void) => { resetPage(); applyDraft({ ...draft, ...patch }); };
  const chip = (on: boolean) => `rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-[var(--link)] bg-[var(--link)]/10 font-medium" : "hover:bg-muted"}`;
  const filtersSlot = (
    <Tabs defaultValue="fields" className="w-full">
    <TabsList className="grid w-full grid-cols-2">
      <TabsTrigger value="fields">Filtreler</TabsTrigger>
      <TabsTrigger value="presets">Hazır Filtreler</TabsTrigger>
    </TabsList>
    <TabsContent value="fields" className="pt-3">
    <div className="space-y-3">
      <Field label="Ürün Adı"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tedarikçi"><SearchSelect value={draft.supplierId} onChange={(v) => setDraft((d) => ({ ...d, supplierId: v, feedId: "" }))} options={facets.suppliers.map((s) => ({ value: s.id, label: s.name }))} /></Field>
        <Field label="Feed"><SearchSelect value={draft.feedId} onChange={(v) => set("feedId", v)} options={feedOpts} /></Field>
      </div>
      <Field label="Kaynak Tipi"><SearchSelect value={draft.sourceType} onChange={(v) => set("sourceType", v)} options={[{ value: "xml", label: "XML" }, { value: "scraper", label: "Scraper" }]} /></Field>
      <Field label="Marka"><SearchSelect value={draft.brand} onChange={(v) => set("brand", v)} options={opts(facets.brands)} /></Field>
      <Field label="Kategori">
        <CategoryFilterField text={draft.category} onText={(v) => set("category", v)} placeholder="kategori içinde ara…"
          path={draft.categoryPath} onPath={(p) => applyDraft({ ...draft, categoryPath: p ?? "", category: p ? "" : draft.category })}
          load={() => fetchPoolCategoryCounts(lockedView ? filters : { ...filters, msc: "not" }, activeView)} />
      </Field>
      <Field label="Tedarikçi Fiyat Değişimi"><SearchSelect value={draft.priceChange} onChange={(v) => set("priceChange", v)} options={[{ value: "drop", label: "Fiyatı düşenler" }, { value: "rise", label: "Fiyatı artanlar" }, { value: "any", label: "Fiyatı değişenler" }]} allLabel="Tümü" /></Field>
      <Field label="Resimsiz Ürünler"><SearchSelect value={draft.noImages ? "1" : ""} onChange={(v) => set("noImages", v === "1")} options={[{ value: "1", label: "Sadece resimsiz" }]} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stok Kodu"><Input value={draft.sku} onChange={(e) => set("sku", e.target.value)} /></Field>
        <Field label="Barkod (GTIN)"><Input value={draft.gtin} onChange={(e) => set("gtin", e.target.value)} /></Field>
      </div>
      <Field label="MPN"><Input value={draft.mpn} onChange={(e) => set("mpn", e.target.value)} /></Field>
      <Field label="Ham Fiyat Aralığı">
        <div className="space-y-2">
          {pb.max > pb.min && (
            <>
              <RangeSlider min={pb.min} max={pb.max} value={[Math.max(pb.min, Math.min(pLo, pb.max)), Math.max(pb.min, Math.min(pHi, pb.max))]} onChange={onPriceSlide} scale="log" />
              <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums"><span>₺{pLo.toLocaleString("tr-TR")}</span><span>₺{pHi.toLocaleString("tr-TR")}</span></div>
            </>
          )}
          <div className="flex items-center gap-2">
            <Input type="number" step="any" placeholder="min" value={draft.priceMin} onChange={(e) => set("priceMin", e.target.value)} />
            <span className="text-muted-foreground">–</span>
            <Input type="number" step="any" placeholder="max" value={draft.priceMax} onChange={(e) => set("priceMax", e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-1">
            {PRICE_PRESETS.map(([label, lo, hi]) => {
              const on = draft.priceMin === lo && draft.priceMax === hi;
              return <button key={label} type="button" className={chip(on)} onClick={() => setDraft((d) => (on ? { ...d, priceMin: "", priceMax: "" } : { ...d, priceMin: lo, priceMax: hi }))}>{label}</button>;
            })}
          </div>
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="KDV Oranı"><SearchSelect value={draft.vat} onChange={(v) => set("vat", v)} options={facets.vats.map((v) => ({ value: v, label: `%${parseFloat(v)}` }))} /></Field>
        <Field label="Para Birimi"><SearchSelect value={draft.currency} onChange={(v) => set("currency", v)} options={facets.currencies.map((c) => ({ value: c, label: `${currencySymbol(c)} ${c}` }))} /></Field>
      </div>
      <Field label="Stok Sayısı">
        <div className="flex items-center gap-2">
          <Input type="number" placeholder="min" value={draft.stockMin} onChange={(e) => set("stockMin", e.target.value)} />
          <span className="text-muted-foreground">–</span>
          <Input type="number" placeholder="max" value={draft.stockMax} onChange={(e) => set("stockMax", e.target.value)} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {STOCK_PRESETS.map(([label, lo]) => {
            const on = draft.stockMin === lo && !draft.stockMax;
            return <button key={label} type="button" className={chip(on)} onClick={() => setDraft((d) => (on ? { ...d, stockMin: "", stockMax: "" } : { ...d, stockMin: lo, stockMax: "" }))}>{label}</button>;
          })}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stok Birimi"><SearchSelect value={draft.stockUnit} onChange={(v) => set("stockUnit", v)} options={opts(facets.stockUnits)} /></Field>
        <Field label="Min. Sipariş"><SearchSelect value={draft.minOrder} onChange={(v) => set("minOrder", v)} options={facets.minOrders.map((m) => ({ value: String(m), label: String(m) }))} /></Field>
      </div>
      <Field label="Durum"><SearchSelect value={draft.status} onChange={(v) => set("status", v)} options={[{ value: "active", label: "Aktif" }, { value: "passive", label: "Pasif" }]} /></Field>
      {activeView === "removed" && (
        <>
          <Field label="Kaldırılma Tarihi">
            <div className="flex items-center gap-2">
              <Input type="date" value={draft.removedFrom} onChange={(e) => set("removedFrom", e.target.value)} />
              <span className="text-muted-foreground">–</span>
              <Input type="date" value={draft.removedTo} onChange={(e) => set("removedTo", e.target.value)} />
            </div>
          </Field>
          <Field label="Eklenme Tarihi">
            <div className="flex items-center gap-2">
              <Input type="date" value={draft.createdFrom} onChange={(e) => set("createdFrom", e.target.value)} />
              <span className="text-muted-foreground">–</span>
              <Input type="date" value={draft.createdTo} onChange={(e) => set("createdTo", e.target.value)} />
            </div>
          </Field>
        </>
      )}
    </div>
    </TabsContent>
    <TabsContent value="presets" className="pt-3">
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Eksik veya boş veriye göre tek tıkla daralt. Birden çoğunu seçip <strong>Uygula</strong>&apos;ya bas — hepsi birlikte uygulanır.</p>
        {PRESETS.map((p) => {
          const active = !!draft[p.key];
          return (
            <button key={p.key} type="button" onClick={() => setDraft((d) => ({ ...d, [p.key]: !d[p.key] }))}
              className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition ${active ? "border-primary bg-primary/10" : "hover:bg-muted/50"}`}>
              <span className="min-w-0"><span className="font-medium">{p.label}</span><span className="block text-[11px] text-muted-foreground">{p.hint}</span></span>
              {active ? <Check className="size-4 shrink-0 text-primary" /> : <span className="size-4 shrink-0" />}
            </button>
          );
        })}
      </div>
    </TabsContent>
    </Tabs>
  );

  return (
    <>
      {!lockedView && (
      <Tabs value={tab} onValueChange={changeView} className="mb-4">
        <TabsList>
          <TabsTrigger value="all">Tüm Ürünler <Badge variant="secondary" className="ml-1.5">{counts.all}</Badge></TabsTrigger>
          <TabsTrigger value="new">Yeni Gelenler <Badge variant="secondary" className="ml-1.5">{counts.new}</Badge></TabsTrigger>
          <TabsTrigger value="removed">Kaldırılanlar <Badge variant="secondary" className="ml-1.5">{counts.removed}</Badge></TabsTrigger>
          <TabsTrigger value="sync">Güncelleme Sırası</TabsTrigger>
        </TabsList>
      </Tabs>
      )}
      {tab === "sync" && !lockedView && <ChannelSyncFeed />}
      {tab !== "sync" && !lockedView && view === "all" && counts.removed > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>Kaldırılan <strong>{counts.removed}</strong> ürün bu listede gösterilmiyor. <button type="button" onClick={() => changeView("removed")} className="font-medium underline underline-offset-2">Kaldırılanlar</button> sekmesinden görebilirsiniz.</span>
        </div>
      )}
      {tab !== "sync" && (
      <DataGrid<PoolProductRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchPoolProductsPage(q, lockedView ? filters : { ...filters, msc: "not" }, activeView)}
        getRowId={(p) => p.id}
        hideSearch
        enableColumnToggle
        key={activeView}
        defaultColumnVisibility={{ ...hiddenDiscounts, removedAt: activeView === "removed", createdAt: activeView !== "removed" }}
        enableSelection={activeView !== "removed"}
        bulkActions={activeView === "removed" ? undefined : [{
          label: "Toplu İşleme Al",
          confirm: "Seçili ürünler işleme alınsın mı? (Zaten işlemde olanlar atlanır)",
          run: async (ids) => { const r = await bulkConvertToMsc(ids); if (r.error && !r.created) { toast.error(r.error); return; } toast.success(`${r.created} MSC oluşturuldu${r.skipped ? ` · ${r.skipped} atlandı` : ""}`); if (r.notice) toast.warning(r.notice, { duration: 10000 }); notifyPendingChanged(); },
        }]}
        rowActions={activeView === "removed" ? undefined : rowActions}
        filtersSlot={filtersSlot}
        toolbarExtra={activeView === "removed" ? undefined : ({ resetPage }) => (
          <>
            <Button size="sm" variant={draft.priceChange === "rise" ? "default" : "outline"} onClick={() => quick({ priceChange: draft.priceChange === "rise" ? "" : "rise" }, resetPage)}><TrendingUp className="size-4" /> Fiyatı Artanlar</Button>
            <Button size="sm" variant={draft.priceChange === "drop" ? "default" : "outline"} onClick={() => quick({ priceChange: draft.priceChange === "drop" ? "" : "drop" }, resetPage)}><TrendingDown className="size-4" /> Fiyatı Azalanlar</Button>
            <Button size="sm" variant={draft.priceChange === "any" ? "default" : "outline"} onClick={() => quick({ priceChange: draft.priceChange === "any" ? "" : "any" }, resetPage)}><ArrowUpDown className="size-4" /> Fiyatı Değişenler</Button>
            <Button size="sm" variant={draft.hasDiscount ? "default" : "outline"} onClick={() => quick({ hasDiscount: !draft.hasDiscount }, resetPage)} title="İskonto tanımlı (iskonto 1–5'ten en az biri > 0) ürünler"><Percent className="size-4" /> İskonto Tanımlı</Button>
          </>
        )}
        onApplyFilters={apply}
        onClearFilters={clear}
        activeFilterCount={activeCount}
        reloadKey={reloadKey}
        initialData={reloadKey === 0 && !hasStored && !lockedView && view === "all" ? initialData : undefined}
      />
      )}
      <Modal open={!!mscRow} onClose={() => setMscRow(null)} title="Ürünü İşleme Al" className="max-w-6xl">
        {mscRow && <MscModal product={mscRow} onClose={() => setMscRow(null)} onCreated={() => { setReloadKey((k) => k + 1); notifyPendingChanged(); }} />}
      </Modal>
      {gallery && <ImageLightbox images={gallery.images} title={gallery.title} onClose={() => setGallery(null)} />}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}
