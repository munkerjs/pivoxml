"use client";
import React, { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Search, ChevronUp, ChevronDown, ChevronsUpDown, Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ColumnsPanel, gridStore, mergeOrder, type GridDensity } from "./ColumnsPanel";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

export interface SimpleColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  /** Sağlanırsa sütun sıralanabilir olur. */
  sortValue?: (row: T) => string | number;
  className?: string;
  headClassName?: string;
  /** Varsayılan gizli (Sütunlar panelinden açılır). */
  defaultHidden?: boolean;
  /** false → gizlenemez (ör. işlem butonları). Boş başlıklı sütunlar da gizlenemez. */
  hideable?: boolean;
}

/**
 * Sayfaya önceden yüklenmiş satırlar için istemci-taraflı arama + sıralamalı tablo.
 * Sunucu-taraflı sayfalama gerektiren büyük listeler için DataGrid kullanın.
 */
export function SimpleGrid<T>({ columns: allColumns, rows, getRowId, searchText, searchPlaceholder, toolbar, emptyText, onRowDoubleClick, columnsPanel = true }: {
  columns: SimpleColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  toolbar?: React.ReactNode;
  emptyText?: string;
  onRowDoubleClick?: (row: T) => void;
  /** Sütunlar paneli (göster/gizle + sıra + yoğunluk). Varsayılan açık. */
  columnsPanel?: boolean;
}) {
  const [q, setQ] = useState("");
  // Sütun tercihleri (görünürlük + sıra + yoğunluk) — sayfa + sütun imzasına özgü, tarayıcıda saklanır.
  const pathname = usePathname();
  const sig = allColumns.map((c) => c.id).join("|");
  const key = columnsPanel ? `velocity:sgrid:${pathname}::${sig}` : null;
  const [prefs, setPrefs] = useState<{ hidden?: string[]; order?: string[]; density?: GridDensity }>({});
  const [panel, setPanel] = useState(false);
  React.useEffect(() => { setPrefs(gridStore.get(key) ?? {}); }, [key]);
  const save = (p: typeof prefs) => { setPrefs(p); gridStore.set(key, p); };
  const canHide = (c: SimpleColumn<T>) => c.hideable !== false && !!c.header;
  const hidden = new Set(prefs.hidden ?? allColumns.filter((c) => c.defaultHidden).map((c) => c.id));
  const order = mergeOrder(prefs.order ?? null, allColumns.map((c) => c.id));
  const byId = new Map(allColumns.map((c) => [c.id, c]));
  const columns = order.map((id) => byId.get(id)!).filter((c) => c && !(hidden.has(c.id) && canHide(c)));
  const [sort, setSort] = useState<{ id: string; desc: boolean } | null>(null);

  const data = useMemo(() => {
    let d = rows;
    if (q && searchText) {
      const ql = q.toLowerCase();
      d = d.filter((r) => searchText(r).toLowerCase().includes(ql));
    }
    if (sort) {
      const col = columns.find((c) => c.id === sort.id);
      if (col?.sortValue) {
        d = [...d].sort((a, b) => {
          const av = col.sortValue!(a), bv = col.sortValue!(b);
          const r = av < bv ? -1 : av > bv ? 1 : 0;
          return sort.desc ? -r : r;
        });
      }
    }
    return d;
  }, [rows, q, sort, columns, searchText]);

  const toggleSort = (id: string) =>
    setSort((s) => (s?.id !== id ? { id, desc: false } : s.desc ? null : { id, desc: true }));

  return (
    <div className="space-y-3">
      {columnsPanel && (
        <ColumnsPanel open={panel} onClose={() => setPanel(false)}
          items={order.map((id) => byId.get(id)!).filter(Boolean).map((c) => ({ id: c.id, label: c.header || c.id, visible: !hidden.has(c.id) || !canHide(c), canHide: canHide(c), sortable: !!c.sortValue }))}
          onToggle={(id) => { const h = new Set(hidden); if (h.has(id)) h.delete(id); else h.add(id); save({ ...prefs, hidden: [...h] }); }}
          onReorder={(ids) => save({ ...prefs, order: ids })}
          onShowAll={() => save({ ...prefs, hidden: [] })}
          onReset={() => { setPrefs({}); gridStore.del(key); }}
          density={prefs.density ?? "normal"} onDensity={(d) => save({ ...prefs, density: d })} />
      )}
      {(toolbar || searchText || columnsPanel) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {columnsPanel && <Button type="button" variant="outline" size="sm" onClick={() => setPanel(true)}><Columns3 className="size-4" /> Sütunlar</Button>}
            {toolbar}
          </div>
          {searchText && (
            <div className="relative w-full max-w-xs">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input className="pl-8" placeholder={searchPlaceholder ?? "Ara..."} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          )}
        </div>
      )}
      <div className="rounded-md border">
        <Table className={prefs.density === "compact" ? "[&_td]:py-1 [&_td]:text-[13px] [&_th]:h-8" : undefined}>
          <TableHeader className="bg-muted/50">
            <TableRow>
              {columns.map((c) => {
                const sorted = sort?.id === c.id ? (sort.desc ? "desc" : "asc") : false;
                return (
                  <TableHead key={c.id} className={c.headClassName}>
                    {c.sortValue ? (
                      <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => toggleSort(c.id)}>
                        {c.header}
                        {sorted === "asc" ? <ChevronUp className="size-3.5" /> : sorted === "desc" ? <ChevronDown className="size-3.5" /> : <ChevronsUpDown className="size-3.5 opacity-50" />}
                      </button>
                    ) : c.header}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 ? (
              <TableRow><TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">{emptyText ?? "Kayıt yok"}</TableCell></TableRow>
            ) : data.map((row) => (
              <TableRow key={getRowId(row)} onDoubleClick={onRowDoubleClick ? () => onRowDoubleClick(row) : undefined}
                className={onRowDoubleClick ? "cursor-pointer" : undefined}>
                {columns.map((c) => <TableCell key={c.id} className={c.className}>{c.cell(row)}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
