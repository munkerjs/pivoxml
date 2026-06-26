"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  Table, UncontrolledDropdown, DropdownToggle, DropdownMenu, DropdownItem,
} from "reactstrap";
import {
  type ColumnDef, flexRender, getCoreRowModel, useReactTable,
  type SortingState, type PaginationState, type RowSelectionState,
} from "@tanstack/react-table";
import { toast } from "react-toastify";

export interface RowAction {
  label: string;
  onClick: () => void | Promise<void>;
  danger?: boolean;
}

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

export interface DataGridProps<T> {
  columns: ColumnDef<T, unknown>[];
  fetcher: (q: DataGridQuery) => Promise<{ rows: T[]; total: number }>;
  getRowId: (row: T) => string;
  enableSelection?: boolean;
  bulkActions?: BulkAction[];
  rowActions?: (row: T) => RowAction[];
  searchPlaceholder?: string;
  reloadKey?: number;
}

export function DataGrid<T>({
  columns, fetcher, getRowId, enableSelection, bulkActions, rowActions, searchPlaceholder, reloadKey = 0,
}: DataGridProps<T>) {
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 });
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [globalFilter, setGlobalFilter] = useState("");
  const [search, setSearch] = useState("");

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    const t = setTimeout(() => {
      setGlobalFilter(search);
      setPagination((p) => ({ ...p, pageIndex: 0 }));
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const selectionColumn: ColumnDef<T, unknown>[] = enableSelection
    ? [{
        id: "__select",
        header: ({ table }) => (
          <input type="checkbox" className="form-check-input"
            checked={table.getIsAllRowsSelected()}
            onChange={table.getToggleAllRowsSelectedHandler()} />
        ),
        cell: ({ row }) => (
          <input type="checkbox" className="form-check-input"
            checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />
        ),
        enableSorting: false,
      }]
    : [];

  const actionsColumn: ColumnDef<T, unknown>[] = rowActions
    ? [{
        id: "__actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => {
          const actions = rowActions(row.original);
          if (actions.length === 0) return null;
          return (
            <UncontrolledDropdown>
              <DropdownToggle tag="button" type="button" className="btn btn-soft-secondary btn-sm">
                <i className="ri-more-2-fill"></i>
              </DropdownToggle>
              <DropdownMenu end>
                {actions.map((a) => (
                  <DropdownItem key={a.label} onClick={() => a.onClick()} className={a.danger ? "text-danger" : undefined}>
                    {a.label}
                  </DropdownItem>
                ))}
              </DropdownMenu>
            </UncontrolledDropdown>
          );
        },
      }]
    : [];

  const table = useReactTable({
    data: rows,
    columns: [...selectionColumn, ...columns, ...actionsColumn],
    state: { sorting, pagination, rowSelection, globalFilter },
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    pageCount: Math.ceil(total / pagination.pageSize) || 0,
    getRowId,
    enableRowSelection: !!enableSelection,
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    onRowSelectionChange: setRowSelection,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
  });

  const refetch = () => {
    setLoading(true);
    fetcherRef.current({ pageIndex: pagination.pageIndex, pageSize: pagination.pageSize, sorting, globalFilter })
      .then((res) => { setRows(res.rows); setTotal(res.total); })
      .catch(() => toast.error("Veri yüklenemedi"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetcherRef.current({ pageIndex: pagination.pageIndex, pageSize: pagination.pageSize, sorting, globalFilter })
      .then((res) => { if (!cancelled) { setRows(res.rows); setTotal(res.total); } })
      .catch(() => { if (!cancelled) toast.error("Veri yüklenemedi"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [pagination.pageIndex, pagination.pageSize, sorting, globalFilter, reloadKey]);

  const selectedIds = Object.keys(rowSelection).filter((k) => rowSelection[k]);

  const runBulk = async (a: BulkAction) => {
    if (a.confirm && !window.confirm(a.confirm)) return;
    try {
      await a.run(selectedIds);
      toast.success("İşlem tamamlandı");
      setRowSelection({});
      refetch();
    } catch {
      toast.error("İşlem başarısız");
    }
  };

  const from = total === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const to = Math.min(total, (pagination.pageIndex + 1) * pagination.pageSize);
  const colCount = table.getAllLeafColumns().length;

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
        <input className="form-control" style={{ maxWidth: 320 }}
          placeholder={searchPlaceholder ?? "Ara..."} value={search}
          onChange={(e) => setSearch(e.target.value)} />
        {enableSelection && selectedIds.length > 0 && bulkActions?.length ? (
          <div className="d-flex gap-2 align-items-center">
            <span className="text-muted">{selectedIds.length} seçili</span>
            {bulkActions.map((a) => (
              <button key={a.label} type="button" className="btn btn-sm btn-danger" onClick={() => runBulk(a)}>{a.label}</button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="table-responsive">
        <Table className="table-bordered table-hover align-middle table-nowrap mb-0">
          <thead className="table-light">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => (
                  <th key={h.id} style={{ cursor: h.column.getCanSort() ? "pointer" : undefined }}
                    onClick={h.column.getToggleSortingHandler()}>
                    {flexRender(h.column.columnDef.header, h.getContext())}
                    {({ asc: " ▲", desc: " ▼" } as Record<string, string>)[h.column.getIsSorted() as string] ?? ""}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={colCount} className="text-center py-4 text-muted">Yükleniyor…</td></tr>
            ) : total === 0 ? (
              <tr><td colSpan={colCount} className="text-center py-4 text-muted">Kayıt yok</td></tr>
            ) : table.getRowModel().rows.map((row) => (
              <tr key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      <div className="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
        <div className="d-flex align-items-center gap-2">
          <span className="text-muted">{from}–{to} / {total}</span>
          <select className="form-select form-select-sm" style={{ width: "auto" }}
            value={pagination.pageSize}
            onChange={(e) => setPagination({ pageIndex: 0, pageSize: Number(e.target.value) })}>
            {[10, 25, 50].map((s) => <option key={s} value={s}>{s}/sayfa</option>)}
          </select>
        </div>
        <div className="btn-group">
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>Önceki</button>
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>Sonraki</button>
        </div>
      </div>
    </div>
  );
}
