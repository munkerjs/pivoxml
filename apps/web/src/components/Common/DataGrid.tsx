"use client";
import * as React from "react";
import { usePathname } from "next/navigation";
import {
  type ColumnDef, flexRender, getCoreRowModel, useReactTable,
  type SortingState, type PaginationState, type RowSelectionState, type VisibilityState, type ColumnSizingState,
} from "@tanstack/react-table";
import { toast } from "sonner";
import { Search, ChevronLeft, ChevronRight, ChevronsUpDown, ChevronUp, ChevronDown, MoreHorizontal, Columns3, SlidersHorizontal, Check, Settings2, Loader2, CheckCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Offcanvas } from "@/components/ui/Offcanvas";
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from "@/components/ui/table";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { confirmDialog } from "@/lib/confirm";
import { ColumnsPanel, gridStore, mergeOrder, type GridDensity } from "./ColumnsPanel";

export interface DataGridQuery {
  pageIndex: number;
  pageSize: number;
  sorting: { id: string; desc: boolean }[];
  globalFilter: string;
}

export interface BulkAction {
  label: string;
  run: (ids: string[]) => Promise<void>;
  confirm?: string;
}

export interface RowAction {
  label: string;
  onClick: () => void | Promise<void>;
  danger?: boolean;
}

export interface DataGridProps<T> {
  columns: ColumnDef<T, unknown>[];
  fetcher: (q: DataGridQuery) => Promise<{ rows: T[]; total: number }>;
  getRowId: (row: T) => string;
  enableSelection?: boolean;
  bulkActions?: BulkAction[];
  rowActions?: (row: T) => RowAction[];
  searchPlaceholder?: string;
  reloadKey?: number;
  enableColumnToggle?: boolean;
  enableSortMenu?: boolean;
  defaultSort?: SortingState;
  /** Açılışta gizli gelecek sütunlar (localStorage'da kayıt yoksa uygulanır). Ör. { discount1: false }. */
  defaultColumnVisibility?: VisibilityState;
  /** Sunucuda ön-yüklenmiş ilk sayfa: açılışta client fetch round-trip'i atlanır. */
  initialData?: { rows: T[]; total: number };
  /** Arama kutusunu (Filtreler offcanvas'ında) gizle. */
  hideSearch?: boolean;
  /** Sol araç çubuğuna ek bileşen. */
  toolbarLeft?: React.ReactNode;
  /**
   * Filtreler/Sütunlar butonlarının YANINA eklenen hızlı filtre düğmeleri.
   * resetPage veriliyor çünkü dışarıdan uygulanan bir filtre grid'i daraltır: 4. sayfadayken
   * basılırsa eski sayfada boş grid kalırdı (offcanvas'taki "Uygula" bunu kendisi yapıyor).
   * reloadKey'e bağlanamaz — onu toplu silme/geri alma gibi 15+ yer bumpluyor ve o durumlarda
   * kullanıcıyı 1. sayfaya fırlatmak istemiyoruz.
   */
  toolbarExtra?: (api: { resetPage: () => void }) => React.ReactNode;
  /** Filtreler offcanvas'ına arama kutusunun altına eklenecek ek filtre alanları. */
  filtersSlot?: React.ReactNode;
  /** "Uygula" tıklanınca (üst bileşen kendi filtre state'ini uygular). */
  onApplyFilters?: () => void;
  /** "Temizle" tıklanınca. */
  onClearFilters?: () => void;
  /** Filtreler butonundaki aktif filtre rozeti. */
  activeFilterCount?: number;
  /** Seçim değiştikçe seçili satır id'lerini üst bileşene bildirir (özel toplu işlem çubuğu için). */
  onSelectionChange?: (ids: string[]) => void;
  /** Verilirse: "Eşleşen tümünü seç (N)" bandı çıkar. Filtreye uyan TÜM id'leri döndürmeli (sayfa değil);
   *  `search` = grid'in o anki arama kutusu. Dönen id'ler rowSelection'a yazılır → görünür satırlar işaretli
   *  görünür, tek tek çıkarma (ayıklama) çalışır. */
  onSelectAllMatching?: (search: string) => Promise<string[]>;
  /** Satıra çift tıklanınca (ör. hızlı marj düzenleme). Metin seçimi/checkbox/link üstündeyken tetiklenmez. */
  onRowDoubleClick?: (row: T) => void;
  /** Satıra tek tıklama (link/buton/kutucuk üstünde ve metin seçiliyken tetiklenmez) — ör. detay açma. */
  onRowClick?: (row: T) => void;
  /** Verilirse çift-tık YALNIZCA bu kolonun (column.id) hücresinde tetiklenir; imleç de yalnız o hücrede pointer olur. */
  doubleClickColumnId?: string;
}

function Checkbox({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={onChange}
      className="size-4 cursor-pointer rounded border-input accent-primary"
    />
  );
}

export function DataGrid<T>({
  columns, fetcher, getRowId, enableSelection, bulkActions, rowActions, searchPlaceholder, reloadKey = 0,
  enableColumnToggle = true, defaultSort, initialData, hideSearch, toolbarLeft, toolbarExtra,
  filtersSlot, onApplyFilters, onClearFilters, activeFilterCount = 0, defaultColumnVisibility, onSelectionChange, onSelectAllMatching, onRowDoubleClick, onRowClick, doubleClickColumnId,
}: DataGridProps<T>) {
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [rows, setRows] = React.useState<T[]>(initialData?.rows ?? []);
  const [total, setTotal] = React.useState(initialData?.total ?? 0);
  // Sunucunun hazırladığı ilk sayfa ancak varsayılan sayfa boyutunu (10) karşılıyorsa yeniden çekilmez.
  const skipFirstLoad = React.useRef(!!initialData && initialData.rows.length >= Math.min(10, initialData.total));
  const [loading, setLoading] = React.useState(false);
  const [sorting, setSorting] = React.useState<SortingState>(defaultSort ?? []);
  const [pagination, setPagination] = React.useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>(defaultColumnVisibility ?? {});
  const [columnSizing, setColumnSizing] = React.useState<ColumnSizingState>({});
  const [columnOrder, setColumnOrder] = React.useState<string[]>([]);
  const [density, setDensity] = React.useState<GridDensity>("normal");
  const [colsOpen, setColsOpen] = React.useState(false);
  const [globalFilter, setGlobalFilter] = React.useState("");

  // Filtreler offcanvas'ı açıkken herhangi bir metin girişinde Enter → uygula. Belge düzeyinde
  // dinlenir çünkü SearchSelect açılır listesi body'ye portal edilir (offcanvas alt ağacında değil).
  /** 1. sayfaya dön. Zaten 0'daysa AYNI referansı döndürür → gereksiz render/fetch olmaz. */
  const resetPage = React.useCallback(() => {
    setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  }, []);
  /** Filtre değişince 1. sayfaya dönülmeli: 4. sayfadayken filtre uygulanırsa eski offset
   *  (ör. 30) daralan sonucu aşar ve grid BOŞ görünürdü. */
  // Uygula/Temizle her zaman yeniden yükler: 1. sayfadayken resetPage durum değiştirmez ve fetcher ref'te tutulduğu için
  // yeni süzgeç kendiliğinden işlenmiyordu (2026-11-29). Ebeveynin süzgeç durumu aynı olayda güncellenir → sonraki render'da
  // fetcherRef yeni süzgeçli fetcher'ı taşır, bu sayaç load etkisini tetikler.
  const [filterTick, setFilterTick] = React.useState(0);
  const applyFilters = React.useCallback(() => {
    resetPage(); onApplyFilters?.(); setFiltersOpen(false); setFilterTick((t) => t + 1);
  }, [resetPage, onApplyFilters]);
  const clearFilters = React.useCallback(() => {
    resetPage(); setSearch(""); onClearFilters?.(); setFiltersOpen(false); setFilterTick((t) => t + 1);
  }, [resetPage, onClearFilters]);

  React.useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (!el || el.tagName !== "INPUT") return;
      e.preventDefault();
      applyFilters();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [filtersOpen, applyFilters]);
  const [search, setSearch] = React.useState("");

  // Sütun görünürlüğünü grid'e özgü bir anahtarla localStorage'da sakla (yenilemede korunur).
  const pathname = usePathname();
  const colSig = React.useMemo(
    () => columns.map((c) => c.id ?? (("accessorKey" in c ? String(c.accessorKey) : "") || "")).join("|"),
    [columns],
  );
  const visStorageKey = enableColumnToggle ? `velocity:grid:cols:${pathname}::${colSig}` : null;
  React.useEffect(() => {
    if (!visStorageKey) return;
    try { const raw = localStorage.getItem(visStorageKey); if (raw) setColumnVisibility(JSON.parse(raw)); } catch { /* yoksay */ }
  }, [visStorageKey]);
  const persistVisibility = (next: VisibilityState) => {
    if (visStorageKey) { try { localStorage.setItem(visStorageKey, JSON.stringify(next)); } catch { /* yoksay */ } }
  };

  // Sütun genişlikleri — TÜM gridlerde (toggle'dan bağımsız) grid'e özgü anahtarla saklanır.
  const sizeStorageKey = `velocity:grid:sizes:${pathname}::${colSig}`;
  React.useEffect(() => {
    try { const raw = localStorage.getItem(sizeStorageKey); if (raw) setColumnSizing(JSON.parse(raw)); else setColumnSizing({}); } catch { /* yoksay */ }
  }, [sizeStorageKey]);
  const persistSizing = (next: ColumnSizingState) => {
    try { localStorage.setItem(sizeStorageKey, JSON.stringify(next)); } catch { /* yoksay */ }
  };
  const resetSizing = () => { setColumnSizing({}); try { localStorage.removeItem(sizeStorageKey); } catch { /* yoksay */ } };
  // Sütun SIRASI (Sütunlar panelinde sürükle-bırak) + satır yoğunluğu — grid'e özgü anahtarla saklanır.
  const orderStorageKey = enableColumnToggle ? `velocity:grid:order:${pathname}::${colSig}` : null;
  const densityStorageKey = `velocity:grid:density:${pathname}`;
  React.useEffect(() => { setColumnOrder(gridStore.get<string[]>(orderStorageKey) ?? []); }, [orderStorageKey]);
  React.useEffect(() => { setDensity(gridStore.get<GridDensity>(densityStorageKey) ?? "normal"); }, [densityStorageKey]);
  const resetAllColumns = () => {
    resetSizing();
    setColumnVisibility(defaultColumnVisibility ?? {});
    if (visStorageKey) { try { localStorage.removeItem(visStorageKey); } catch { /* yoksay */ } }
    setColumnOrder([]); gridStore.del(orderStorageKey);
    setDensity("normal"); gridStore.del(densityStorageKey);
  };

  // Özel sütun resize: İLK sürüklemede tüm sütunların mevcut DOM genişlikleri tohumlanır —
  // böylece sabit düzene geçişte yalnız sürüklenen sütun değişir (eskiden hepsi 150px'e zıplıyordu).
  const tableWrapRef = React.useRef<HTMLDivElement>(null);
  const [resizingCol, setResizingCol] = React.useState<string | null>(null);
  const seedFromDom = React.useCallback((): ColumnSizingState => {
    const seed: ColumnSizingState = { ...columnSizing };
    tableWrapRef.current?.querySelectorAll("thead th[data-colid]").forEach((el) => {
      const id = el.getAttribute("data-colid");
      if (id && seed[id] == null) seed[id] = Math.round((el as HTMLElement).getBoundingClientRect().width);
    });
    return seed;
  }, [columnSizing]);
  const startResize = (e: React.MouseEvent | React.TouchEvent, colId: string) => {
    e.preventDefault(); e.stopPropagation();
    const seed = seedFromDom();
    const startW = seed[colId] ?? 150;
    const startX = "touches" in e ? e.touches[0].clientX : e.clientX;
    setColumnSizing(seed); persistSizing(seed); setResizingCol(colId);
    const move = (ev: MouseEvent | TouchEvent) => {
      const x = "touches" in ev ? (ev.touches[0]?.clientX ?? startX) : (ev as MouseEvent).clientX;
      const w = Math.max(48, Math.round(startW + (x - startX)));
      setColumnSizing((prev) => { const next = { ...prev, [colId]: w }; persistSizing(next); return next; });
    };
    const up = () => {
      setResizingCol(null);
      window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
      window.removeEventListener("touchmove", move); window.removeEventListener("touchend", up);
    };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
    window.addEventListener("touchmove", move); window.addEventListener("touchend", up);
  };
  // Ekrana göre ayarla: mevcut genişlikleri kapsayıcı genişliğine oranla ölçekle.
  const fitToScreen = () => {
    const wrap = tableWrapRef.current;
    if (!wrap) return;
    const seed = seedFromDom();
    const totalW = Object.values(seed).reduce((a, b) => a + b, 0);
    const target = wrap.clientWidth;
    if (totalW <= 0) return;
    const f = target / totalW;
    const next: ColumnSizingState = {};
    for (const [k, v] of Object.entries(seed)) next[k] = Math.max(48, Math.round(v * f));
    setColumnSizing(next); persistSizing(next);
  };

  const fetcherRef = React.useRef(fetcher);
  fetcherRef.current = fetcher;

  React.useEffect(() => {
    const t = setTimeout(() => {
      setGlobalFilter(search);
      resetPage(); // arama daraltınca da eski sayfada boş kalmasın
    }, 300);
    return () => clearTimeout(t);
  }, [search, resetPage]);

  const selectionColumn: ColumnDef<T, unknown>[] = enableSelection
    ? [{
        id: "__select",
        header: ({ table }) => (
          <Checkbox checked={table.getIsAllRowsSelected()} onChange={() => table.toggleAllRowsSelected()} />
        ),
        cell: ({ row }) => <Checkbox checked={row.getIsSelected()} onChange={() => row.toggleSelected()} />,
        enableSorting: false, enableResizing: false, size: 40,
      }]
    : [];

  const actionsColumn: ColumnDef<T, unknown>[] = rowActions
    ? [{
        id: "__actions",
        header: "",
        enableSorting: false, enableResizing: false, size: 48,
        cell: ({ row }) => {
          const actions = rowActions(row.original);
          if (actions.length === 0) return null;
          return (
            <div className="text-right">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-8">
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {actions.map((a) => (
                    <DropdownMenuItem key={a.label} variant={a.danger ? "destructive" : "default"} onClick={() => a.onClick()}>
                      {a.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      }]
    : [];

  // Kullanıcı sırası (yalnız veri sütunları); seçim kutusu başta, satır menüsü sonda sabit.
  const dataColIds = columns.map((c) => c.id ?? (("accessorKey" in c ? String(c.accessorKey) : "") || "")).filter(Boolean);
  const userOrder = mergeOrder(columnOrder, dataColIds);
  const fullOrder = [...(enableSelection ? ["__select"] : []), ...userOrder, ...(rowActions ? ["__actions"] : [])];

  // TanStack, veri alanı (accessor) olmayan sütunu ASLA sıralanabilir saymaz (getCanSort → !!accessorFn).
  // Sıralama sunucuda (manualSorting) olduğu için: açıkça enableSorting:true verilmiş hesaplanan sütunlara boş
  // accessor eklenir → başlık tıklanır, sıralama id'si fetcher'a gider.
  const sortableColumns = React.useMemo(() => columns.map((c) => {
    const def = c as ColumnDef<T, unknown> & { accessorKey?: unknown; accessorFn?: unknown };
    return def.enableSorting === true && def.accessorKey === undefined && def.accessorFn === undefined
      ? ({ ...c, accessorFn: () => null } as ColumnDef<T, unknown>) : c;
  }), [columns]);

  const table = useReactTable({
    data: rows,
    columns: [...selectionColumn, ...sortableColumns, ...actionsColumn],
    state: { sorting, pagination, rowSelection, globalFilter, columnVisibility, columnSizing, columnOrder: fullOrder },
    enableColumnResizing: true,
    columnResizeMode: "onChange",
    onColumnSizingChange: (updater) => setColumnSizing((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      persistSizing(next);
      return next;
    }),
    manualPagination: true,
    manualSorting: true,
    // Çoklu sıralama: Shift / Ctrl / Cmd + tık sıralamaya sütun ekler (en fazla 3; fetcher sorting[] alır).
    isMultiSortEvent: (e) => { const m = e as MouseEvent; return !!(m?.shiftKey || m?.ctrlKey || m?.metaKey); },
    maxMultiSortColCount: 3,
    manualFiltering: true,
    pageCount: Math.ceil(total / pagination.pageSize) || 0,
    getRowId,
    enableRowSelection: !!enableSelection,
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    onRowSelectionChange: setRowSelection,
    onColumnVisibilityChange: (updater) => setColumnVisibility((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      persistVisibility(next);
      return next;
    }),
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
  });

  // Yarış koruması: hızlı ardışık istekler (sayfa→sayfa, 3sn canlı reload) sırasında YAVAŞ dönen ESKİ
  // yanıt yenisini ezmesin. Her istek bir sıra no alır; yalnız en son isteğin sonucu uygulanır.
  const reqSeq = React.useRef(0);
  const load = React.useCallback(() => {
    const myReq = ++reqSeq.current;
    setLoading(true);
    fetcherRef.current({ pageIndex: pagination.pageIndex, pageSize: pagination.pageSize, sorting, globalFilter })
      .then((res) => {
        if (myReq !== reqSeq.current) return; // bayat yanıt: daha yeni bir istek başladı → yoksay
        // Emniyet ağı: sayfa aralık DIŞINDA kaldıysa (veri var ama bu sayfada yok — ör. filtre
        // DataGrid dışından daraltıldı ya da satırlar silindi) 1. sayfaya dön. pageIndex>0 şartı
        // döngüyü engeller.
        if (res.rows.length === 0 && res.total > 0 && pagination.pageIndex > 0) { resetPage(); return; }
        setRows(res.rows); setTotal(res.total);
      })
      .catch(() => { if (myReq === reqSeq.current) toast.error("Veri yüklenemedi"); })
      .finally(() => { if (myReq === reqSeq.current) setLoading(false); });
  }, [pagination.pageIndex, pagination.pageSize, sorting, globalFilter, resetPage]);

  React.useEffect(() => {
    if (skipFirstLoad.current) { skipFirstLoad.current = false; return; }
    load();
  }, [load, reloadKey, filterTick]);

  const selectedIds = Object.keys(rowSelection).filter((k) => rowSelection[k]);
  React.useEffect(() => { onSelectionChange?.(selectedIds); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [rowSelection]);
  React.useEffect(() => { setRowSelection({}); }, [reloadKey]); // yeniden yüklemede seçimi temizle

  // "Eşleşen tümünü seç": filtreye uyan TÜM id'leri rowSelection'a yaz (görünür satırlar işaretli olur;
  // tek tek çıkarma = ayıklama). allMatched = seçim tam olarak eşleşen sayıya eşit (tümü seçili banner'ı).
  const [selectAllBusy, setSelectAllBusy] = React.useState(false);
  const allMatched = total > 0 && selectedIds.length >= total;
  const selectAllMatching = async () => {
    if (!onSelectAllMatching) return;
    setSelectAllBusy(true);
    try {
      const ids = await onSelectAllMatching(globalFilter);
      setRowSelection(Object.fromEntries(ids.map((id) => [id, true])));
    } finally { setSelectAllBusy(false); }
  };

  const runBulk = async (a: BulkAction) => {
    if (a.confirm && !(await confirmDialog({ text: a.confirm, danger: true, confirmText: "Evet" }))) return;
    try {
      await a.run(selectedIds);
      toast.success("İşlem tamamlandı");
      setRowSelection({});
      load();
    } catch {
      toast.error("İşlem başarısız");
    }
  };

  const from = total === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const to = Math.min(total, (pagination.pageIndex + 1) * pagination.pageSize);
  const colCount = table.getAllLeafColumns().length;
  // En az bir sütun yeniden boyutlandırıldıysa tabloyu sabit düzene geçir (auto düzende width'ler yok sayılır).
  const hasSizing = Object.keys(columnSizing).length > 0;
  const colLabel = (c: { id: string; columnDef: { header?: unknown; meta?: unknown } }) =>
    (c.columnDef.meta as { label?: string } | undefined)?.label || (typeof c.columnDef.header === "string" && c.columnDef.header ? c.columnDef.header : c.id);
  const showFilters = !hideSearch || !!filtersSlot;

  const leafById = new Map(table.getAllLeafColumns().map((c) => [c.id, c]));
  const panelItems = userOrder.map((id) => leafById.get(id)).filter((c): c is NonNullable<typeof c> => !!c).map((c) => ({
    id: c.id, label: colLabel(c), visible: c.getIsVisible(), canHide: c.getCanHide(), width: columnSizing[c.id] ?? null, sortable: c.getCanSort(),
  }));

  return (
    <div className="space-y-3">
      {enableColumnToggle && (
        <ColumnsPanel open={colsOpen} onClose={() => setColsOpen(false)} items={panelItems}
          onToggle={(id) => leafById.get(id)?.toggleVisibility()}
          onReorder={(ids) => { setColumnOrder(ids); gridStore.set(orderStorageKey, ids); }}
          onShowAll={() => { const next: VisibilityState = {}; setColumnVisibility(next); persistVisibility(next); }}
          onReset={resetAllColumns} onResetWidths={resetSizing} onFit={fitToScreen}
          density={density} onDensity={(d) => { setDensity(d); gridStore.set(densityStorageKey, d); }} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {toolbarLeft}
          {showFilters && (
            <Button variant="outline" size="sm" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal className="size-4" /> Filtreler
              {activeFilterCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeFilterCount}</span>}
            </Button>
          )}
          {enableColumnToggle && (
            <Button variant="outline" size="sm" onClick={() => setColsOpen(true)}><Columns3 className="size-4" /> Sütunlar</Button>
          )}
          {toolbarExtra?.({ resetPage })}
        </div>
        {enableSelection && selectedIds.length > 0 && bulkActions?.length ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{selectedIds.length} seçili</span>
            {bulkActions.map((a) => (
              <Button key={a.label} variant="destructive" size="sm" onClick={() => runBulk(a)}>{a.label}</Button>
            ))}
          </div>
        ) : null}
      </div>

      {/* "Eşleşen tümünü seç" bandı: sayfa seçiliyken filtreye uyan TÜM ürünü tek tıkla seç. */}
      {enableSelection && onSelectAllMatching && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          {allMatched ? (
            <>
              <CheckCheck className="size-4 text-primary" />
              <span>Eşleşen <strong>{total.toLocaleString("tr")}</strong> ürünün tümü seçili.</span>
              <button type="button" onClick={() => setRowSelection({})} className="font-medium text-primary underline-offset-2 hover:underline">Seçimi temizle</button>
            </>
          ) : (
            <>
              <span className="text-muted-foreground"><strong className="text-foreground">{selectedIds.length.toLocaleString("tr")}</strong> ürün seçili.</span>
              <button type="button" onClick={selectAllMatching} disabled={selectAllBusy}
                className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline disabled:opacity-60">
                {selectAllBusy ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCheck className="size-3.5" />}
                Eşleşen tüm {total.toLocaleString("tr")} ürünü seç
              </button>
            </>
          )}
        </div>
      )}

      <div ref={tableWrapRef} className="overflow-x-auto rounded-md border">
        <Table className={cn(hasSizing && "table-fixed", density === "compact" && "[&_td]:py-1 [&_td]:text-[13px] [&_th]:h-8")} style={hasSizing ? { width: table.getTotalSize() } : undefined}>
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((h) => {
                  const canSort = h.column.getCanSort();
                  const sorted = h.column.getIsSorted();
                  const canResize = h.column.getCanResize();
                  return (
                    <TableHead key={h.id} data-colid={h.column.id} className={cn("relative", hasSizing && "overflow-hidden")} style={hasSizing ? { width: h.getSize() } : undefined}>
                      {canSort ? (
                        <button className="inline-flex max-w-full items-center gap-1 truncate hover:text-foreground" onClick={h.column.getToggleSortingHandler()}
                          title="Sırala · Shift / Ctrl / ⌘ + tık: sıralamaya ekle (çoklu)">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sorted === "asc" ? <ChevronUp className="size-3.5 shrink-0" /> : sorted === "desc" ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />}
                          {sorted && sorting.length > 1 && <span className="grid size-4 shrink-0 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">{h.column.getSortIndex() + 1}</span>}
                        </button>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                      {canResize && (
                        // Sütun genişletme tutamağı — sürükle: genişlik (yalnız BU sütun değişir); çift tık: sıfırla.
                        <span
                          onMouseDown={(e) => startResize(e, h.column.id)}
                          onTouchStart={(e) => startResize(e, h.column.id)}
                          onDoubleClick={() => h.column.resetSize()}
                          onClick={(e) => e.stopPropagation()}
                          title="Sürükle: sütun genişliği · Çift tık: sıfırla"
                          className="group/rz absolute top-0 right-0 z-10 flex h-full w-3 cursor-col-resize touch-none select-none items-stretch justify-end"
                        >
                          <span className={cn("w-0.5 transition-colors", resizingCol === h.column.id ? "bg-primary" : "bg-border group-hover/rz:bg-primary")} />
                        </span>
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className={loading && rows.length > 0 ? "opacity-50 transition-opacity" : undefined}>
            {loading && rows.length === 0 ? (
              // İlk yükleme: iskelet satırları (kademeli his, blank yerine).
              Array.from({ length: Math.min(pagination.pageSize, 8) }).map((_, i) => (
                <TableRow key={`sk_${i}`}>
                  {Array.from({ length: colCount }).map((__, j) => (
                    <TableCell key={j}><div className="h-4 w-full animate-pulse rounded bg-muted" /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : total === 0 ? (
              <TableRow><TableCell colSpan={colCount} className="h-24 text-center text-muted-foreground">Kayıt yok</TableCell></TableRow>
            ) : table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} data-state={row.getIsSelected() ? "selected" : undefined}
                onClick={onRowClick ? (e) => {
                  if ((e.target as HTMLElement).closest("a,button,input,select,textarea,label")) return;
                  if ((window.getSelection()?.toString() ?? "").length > 0) return;
                  onRowClick(row.original);
                } : undefined}
                onDoubleClick={onRowDoubleClick ? (e) => {
                  // Link/checkbox/buton üstünde ya da metin seçiliyken tetikleme.
                  if ((e.target as HTMLElement).closest("a,button,input,select,textarea")) return;
                  if ((window.getSelection()?.toString() ?? "").length > 0) return;
                  // Kolon-kapsamlı: sadece belirtilen kolonun hücresinde tetikle.
                  if (doubleClickColumnId && !(e.target as HTMLElement).closest(`[data-col="${doubleClickColumnId}"]`)) return;
                  onRowDoubleClick(row.original);
                } : undefined}
                className={(onRowDoubleClick && !doubleClickColumnId) || onRowClick ? "cursor-pointer" : undefined}>
                {row.getVisibleCells().map((cell) => (
                  // Sabit-genişlik modunda hücre içindeki sabit `max-w-[Npx]` kısıtlarını kaldır ki
                  // sütun genişletilince metnin devamı görünsün (truncate hücre genişliğine göre çalışır).
                  <TableCell key={cell.id} data-col={cell.column.id} className={cn(
                    hasSizing ? "overflow-hidden [&_*]:max-w-full!" : undefined,
                    // Kolon-kapsamlı çift-tık hedefi: imleç pointer + çift-tıkta metin seçilmesin.
                    onRowDoubleClick && doubleClickColumnId === cell.column.id ? "cursor-pointer select-none" : undefined,
                  )} style={hasSizing ? { width: cell.column.getSize(), maxWidth: cell.column.getSize() } : undefined}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>{from}–{to} / {total}</span>
          <select
            className="h-8 rounded-md border border-input bg-background px-2 text-sm"
            value={pagination.pageSize}
            onChange={(e) => setPagination({ pageIndex: 0, pageSize: Number(e.target.value) })}
          >
            {[10, 25, 50, 100, 200, 500, 1000].map((s) => <option key={s} value={s}>{s}/sayfa</option>)}
          </select>
        </div>
        <div className="flex gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm"><Settings2 className="size-4" /> Tablo Ayarları</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={fitToScreen}>Ekrana göre ayarla</DropdownMenuItem>
              <DropdownMenuItem onClick={resetSizing} disabled={!hasSizing}>Sütun genişliklerini sıfırla</DropdownMenuItem>
              <DropdownMenuItem onClick={resetAllColumns}>Sütunları sıfırla (görünürlük + sıra + genişlik)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
            <ChevronLeft className="size-4" /> Önceki
          </Button>
          <Button variant="outline" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            Sonraki <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      {showFilters && (
        <Offcanvas open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filtreler"
          footer={
            <div className="flex justify-between gap-2">
              <Button variant="outline" size="sm" onClick={clearFilters}>Temizle</Button>
              <Button size="sm" onClick={applyFilters}>Uygula</Button>
            </div>
          }>
          <div className="space-y-4">
            {!hideSearch && (
              <div className="space-y-1.5">
                <Label className="text-xs">Arama</Label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input className="pl-8" placeholder={searchPlaceholder ?? "Ara..."} value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
              </div>
            )}
            {filtersSlot}
          </div>
        </Offcanvas>
      )}
    </div>
  );
}
