"use client";
import React, { useMemo, useState } from "react";
import { Search, ChevronUp, ChevronDown, ChevronsUpDown } from "lucide-react";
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
}

/**
 * Sayfaya önceden yüklenmiş satırlar için istemci-taraflı arama + sıralamalı tablo.
 * Sunucu-taraflı sayfalama gerektiren büyük listeler için DataGrid kullanın.
 */
export function SimpleGrid<T>({ columns, rows, getRowId, searchText, searchPlaceholder, toolbar, emptyText, onRowDoubleClick }: {
  columns: SimpleColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  toolbar?: React.ReactNode;
  emptyText?: string;
  onRowDoubleClick?: (row: T) => void;
}) {
  const [q, setQ] = useState("");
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
      {(toolbar || searchText) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">{toolbar}</div>
          {searchText && (
            <div className="relative w-full max-w-xs">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input className="pl-8" placeholder={searchPlaceholder ?? "Ara..."} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          )}
        </div>
      )}
      <div className="rounded-md border">
        <Table>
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
