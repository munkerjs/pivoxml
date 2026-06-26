# Server-side DataGrid + Theme Alignment — Design

**Date:** 2026-06-26
**Status:** Approved (design) — pending plan
**Builds on:** admin panel (merged to `main`)

---

## 1. Context

Tables were built as plain Bootstrap markup (e.g. `/admin/users`), not using the theme's
grid. This introduces a **reusable, theme-native server-side DataGrid** (the foundation
for all future tables: users, suppliers, products, channels) and aligns admin cards/forms
to Velzon conventions. Decision: build on **@tanstack/react-table v8** (the base of
Velzon's `TableContainer`) in server-side ("manual") mode — matches the theme exactly with
no heavy non-theme dependency.

## 2. Reusable `<DataGrid>` (`apps/web/src/components/common/DataGrid.tsx`)

Client component built on `@tanstack/react-table` with `manualPagination`,
`manualSorting`, `manualFiltering` (all server-side). Props:

```ts
interface DataGridQuery {
  pageIndex: number; pageSize: number;
  sorting: { id: string; desc: boolean }[];
  globalFilter: string;
}
interface DataGridProps<T> {
  columns: ColumnDef<T>[];
  fetcher: (q: DataGridQuery) => Promise<{ rows: T[]; total: number }>;
  getRowId: (row: T) => string;
  enableSelection?: boolean;
  bulkActions?: { label: string; run: (ids: string[]) => Promise<void>; confirm?: string }[];
  searchPlaceholder?: string;
}
```

Behavior/markup (Velzon `TableContainer` look — reactstrap `Table` + `table` classes):
- Debounced global search box (300ms) → refetch.
- Sortable headers: click toggles asc/desc; updates `sorting` → refetch.
- Pagination: prev/next + page-size select; shows "X–Y / total".
- Selection (when `enableSelection`): per-row checkbox + header select-all (current page);
  when any selected, a bulk-action bar appears with the `bulkActions` buttons. A bulk
  action with `confirm` shows a `window.confirm` first, runs, then refetches.
- Loading state while fetching; empty state when `total === 0`.
- Toasts via **react-toastify** on action success/failure.

## 3. Server-side data contract

- Each grid gets a **server action** `fetchXPage(q: DataGridQuery): Promise<{rows,total}>`
  that does pagination/sort/filter in SQL (Drizzle `limit`/`offset`, `orderBy`, `ilike`).
  Admin grids use the admin db handle; tenant grids use `withTenant`. Each action is
  guarded (`requirePlatformAdmin` for admin grids).
- The grid's query/filter/sort logic lives in a tested `@velocity/db` helper where the SQL
  is non-trivial (see Users).

## 4. Apply to Users (`/admin/users`)

- `@velocity/db`: `listUsersPage(query)` → `{ rows: {id,email,name,memberCount,isPlatformAdmin,createdAt}[], total }`
  (search `email`/`name` via `ilike`, sortable by `email`/`createdAt`, paginated) and
  `deleteUsers(ids)` (deletes users; memberships/consents cascade via FK).
- `actions.ts`: `fetchUsersPage` (wraps `listUsersPage`, `requirePlatformAdmin`),
  `bulkDeleteUsers(ids)` (guard + `deleteUsers`; refuse to delete the caller's own id),
  `togglePlatformAdmin` (existing).
- `page.tsx`: renders `<DataGrid>` with columns (email, name, #tenant, platform-admin
  badge, row action "Admin yap/kaldır") + bulk action "Seçilenleri sil" (confirm).

## 5. Toast + theme cards/forms

- Standardize on **react-toastify**: add `<ToastContainer position="top-right" />` in
  `ClientProviders`; remove the existing `react-hot-toast` `<Toaster>` (avoid two systems).
- Admin pages use Velzon card conventions (`Card`/`CardHeader`/`CardBody` from reactstrap,
  consistent spacing). The settings form is already close; tighten to the convention.

## 6. Testing

- **Unit (Vitest + Testcontainers, `@velocity/db`):** `listUsersPage` — pagination
  (limit/offset), sort (order), search (ilike) return expected rows/total; `deleteUsers`
  removes rows and cascades memberships.
- **Build + preview smoke:** users grid loads; search/sort/paginate refetch; select rows →
  bulk delete shows a toast and the row disappears; toggling admin shows a toast.

## 7. Non-Goals

- Per-column filter UIs (only global search this round; column filters can be added later
  via the same `manualFiltering` path).
- CSV export, column reordering/resizing, virtualization (add when a grid needs 10k+ rows).
- Converting tenant-facing grids yet (this round delivers the component + Users).
