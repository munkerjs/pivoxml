# UI Rebuild on Tailwind + shadcn/ui — Plan

**Goal:** Replace the Velzon (Bootstrap/SCSS) UI with a modern Tailwind v4 + shadcn/ui
admin panel — collapsible sidebar shell, dark mode, server-side DataGrids, Sonner toasts,
SweetAlert2 confirmations — keeping the backend (`@velocity/db`, `@velocity/auth`,
Auth.js, server actions, middleware) untouched.

**User mandate:** full-featured admin panel first (DataGrids, server-side, toastr,
SweetAlert all working), wire real DB features on top afterwards. Proceed autonomously.

## Slices

- **A — Foundation + shell:** Tailwind v4 + shadcn setup; remove Velzon global styles/deps;
  theme tokens (light/dark via next-themes); app shell (Sidebar + header, breadcrumb, theme
  toggle, user menu, admin toggle); dashboard re-skin. Sonner mounted.
- **B — Users DataGrid:** shadcn Table + TanStack (server-side search/sort/paginate),
  row "…" DropdownMenu, bulk select + bulk delete, SweetAlert2 confirm, Sonner toasts.
- **C — Settings:** shadcn Tabs (Site/Google/Mail/AI/Payment) wired to existing saveSettings.
- **D — Auth pages:** login/register/forgot in shadcn (centered card), wired to Auth.js.
- **E — Public site:** home/about/pricing/contact/legal in Tailwind.
- **F — Cleanup:** delete Velzon src (layouts, slices, scss, reactstrap usages) + drop
  bootstrap/reactstrap/sass/firebase/etc. deps; simplify next.config.

## Tech
Tailwind v4 (`@tailwindcss/postcss`), shadcn/ui (new-york, neutral), next-themes, sonner,
sweetalert2, lucide-react, @tanstack/react-table (kept). Backend packages unchanged.

## Verification
Each slice: build green + browser smoke (click through, confirm interactions work) +
screenshots. Backend tests stay green.
