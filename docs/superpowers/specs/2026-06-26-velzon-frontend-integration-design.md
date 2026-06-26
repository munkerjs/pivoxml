# Velzon Frontend Integration & Public Site — Design

**Date:** 2026-06-26
**Status:** Approved (design) — pending spec review → plan
**Builds on:** Foundation Core + Foundation App (merged to `main`)

---

## 1. Context

The user owns the **Velzon 4.4.3** premium admin theme (Next.js 16 + React 19, App
Router, **Bootstrap 5.3 + reactstrap + SCSS + Redux Toolkit**). We will adopt Velzon as
the basis of `apps/web` and graft our existing backend (Auth.js logic in
`packages/auth`, Drizzle + RLS in `packages/db`) into it. The current minimal Tailwind
`apps/web` UI (placeholder landing/login/dashboard) is replaced; the backend packages
are preserved unchanged.

### Decisions locked during brainstorming

- **Integration strategy:** Velzon is the base; our backend is grafted in. Stack becomes
  Bootstrap/SCSS/Redux; `apps/web` moves to **Next 16**. Tailwind is dropped from
  `apps/web`.
- **Tenant routing:** **Session-based, flat routes** (no `/t/[slug]` segment). Active
  tenant lives in the session; switched via a topbar control. RLS is enforced via
  `withTenant(activeTenantId)` regardless of URL.
- **Registration:** **Self-serve is now in scope** (it was deferred in Foundation).
  Registering creates a **new tenant + an owner user** (classic SaaS signup).
- **Pricing:** informational only (plans displayed); **no payment/billing** yet.
- **Legal pages:** scaffolded with **template/placeholder text**; the user supplies final
  legally-binding content (KVKK/privacy/etc.). We build the structure + consent capture.
- **Consent:** required **KVKK + Membership Agreement**; optional **Commercial Message**.
  Stored with type + version + timestamp + IP for KVKK proof.

### What we keep / cut from Velzon

**Keep:** the shell (`Header`, `Sidebar`, `Footer`, `VerticalLayout`, `RightSidebar`), the
**Layout Redux slice** (theme engine: sidebar type, dark mode, etc.), all SCSS + assets,
the component library (reactstrap, ApexCharts, gridjs/react-table, formik/yup forms),
and the **ecommerce components** (useful reference for our product/order screens). Also
the **landing/pages** components (for the public marketing site).

**Cut/replace:** `FakeBackendProvider` (axios-mock-adapter), the mock `auth` slice + login
thunk + `authUser` cookie middleware, `firebase`, `react-router-dom`, and demo pages we
don't need (crypto, nft, job, blog, etc. — pruned as they get in the way).

---

## 2. Decomposition

This work is split into two independently shippable slices. Slice 2 builds on Slice 1.

| Slice | Scope | Depends on |
|-------|-------|-----------|
| **1 — Velzon integration + admin shell + login** | Velzon running as `apps/web` in the pnpm monorepo, Auth.js login via Velzon's login UI, session-based middleware, Velzon shell for authed users, Velocity sidebar menu, topbar tenant switcher, one tenant-scoped data read proving the wiring, bloat pruned | Foundation (merged) |
| **2 — Public site + registration + legal/consent** | Public marketing pages, register + forgot-password, legal pages, consent-capturing registration that creates tenant+owner | Slice 1 |

Each slice gets its own implementation plan. **Slice 1 is detailed below for immediate
planning; Slice 2 is specified at requirements level and gets its own plan when reached.**

---

## 3. Slice 1 — Velzon integration + admin shell + login

### 3.1 How Velzon lands in the monorepo

- Velzon's `src/`, `public/`, and configs become the new `apps/web`, replacing the
  placeholder UI. The package is renamed to `@velocity/web` and joined to the pnpm
  workspace; its dependencies are installed via pnpm (not yarn/npm).
- `apps/web` depends on `@velocity/db` and `@velocity/auth` (workspace) plus `next-auth`
  and `@node-rs/argon2`.
- `next.config` keeps Velzon's webpack/Sass setup; we add `transpilePackages`
  (`@velocity/db`, `@velocity/auth`) and the `@node-rs/argon2` external + `serverExternalPackages`
  handling proven in Foundation App.
- **Next 16** for `apps/web`. Auth.js v5 and our middleware adapt to 16.
- Tailwind is removed from `apps/web` (Velzon uses Bootstrap/SCSS).

### 3.2 Auth & tenant grafting

- **Root providers:** keep Velzon's `ClientProviders` (Redux + Toaster) but remove
  `FakeBackendProvider`. Add the Auth.js `SessionProvider` if any client component needs
  the session.
- **Login:** keep Velzon's login UI (`components/auth/Login`); rewire its submit to our
  `signIn("credentials", …)` (the `auth.ts`/`auth.config.ts` from Foundation App move into
  the Velzon app).
- **Middleware:** replace Velzon's `authUser`-cookie middleware with our Auth.js
  session-based middleware. Public paths: `/login` (+ Slice 2 public/auth/legal paths).
  All other app routes require a session; unauthenticated → `/login`.
- **Active tenant:** carried in the session (from `memberships`, as in Foundation). The
  topbar profile area gets a **tenant switcher**; switching updates the active tenant.
  Server components/actions read data via `withTenant(activeTenantId)` → RLS enforced.
- **Sidebar menu:** replace Velzon's demo `LayoutMenuData` with the **Velocity menu**:
  Dashboard, Tedarikçiler, Import, Kurallar, Eşleştirme, Ürünler, Kanallar, Ayarlar.
  Pages may be placeholders this slice.

### 3.3 "Done" for Slice 1

- `pnpm dev` (port 3100) serves Velzon; `apps/web` builds green.
- A seeded user logs in through Velzon's login UI; session-based middleware protects
  routes; logout works.
- Authenticated user sees the Velzon shell (sidebar/topbar/theme + dark-mode toggle).
- Velocity sidebar menu in place; topbar tenant switcher present; active tenant in
  session; **one** server component reads tenant-scoped data via `withTenant` to prove the
  wiring end-to-end.
- Pruned: `firebase`, `react-router-dom`, `FakeBackendProvider`, mock auth slice/cookie,
  and demo pages that break the build or are clearly irrelevant.

### 3.4 Build-green strategy (tech debt, tracked)

Velzon ships with `typescript.ignoreBuildErrors: true` and demo pages that depend on the
mock backend. Strategy: keep `ignoreBuildErrors` initially to get it running, prune
problem demo pages, then re-enable strict type-checking for the code **we** own. Recorded
as tech debt to tighten in a later pass.

---

## 4. Slice 2 — Public site + registration + legal/consent (requirements)

Detailed plan produced when we reach this slice. Captured requirements:

### 4.1 Public marketing pages (Velzon landing/NonAuthLayout)

- `/` Anasayfa (landing), `/hakkimizda` (About), `/fiyatlandirma` (Pricing — informational,
  no payment), `/iletisim` (Contact — form posts to a stub/contact handler).
- Built from Velzon's landing/pages components; copy refined later by the user.

### 4.2 Auth pages

- `/register` (Kayıt Ol), `/forgot-password` (Şifremi Unuttum). `/login` ships in Slice 1.
- **Forgot-password:** token-based reset; email delivery is stubbed/logged initially (real
  SMTP later).

### 4.3 Legal pages

- `/kvkk`, `/gizlilik`, `/ticari-ileti`, `/uyelik-sozlesmesi`. Template content now; the
  user finalizes legally-binding text. Each legal document has a **version** constant.

### 4.4 Registration with consent

- The register form requires consent checkboxes: **KVKK** and **Üyelik Sözleşmesi**
  (mandatory — cannot submit unchecked), **Ticari İleti** (optional opt-in).
- On submit (single DB transaction): create user (argon2 hash) → create tenant → create
  owner membership → write **consent** rows.
- New DB table **`consents`** (added in `packages/db`): `id`, `user_id`, `tenant_id`,
  `document_type` (`kvkk` | `privacy` | `commercial_message` | `membership_agreement`),
  `document_version`, `accepted` (bool), `accepted_at`, `ip`. Required consents must be
  `accepted = true` to complete registration; commercial-message may be false.
- After registration the user is signed in and lands on the dashboard of their new tenant.

### 4.5 Approved deltas (2026-06-26)

- **Register fields:** Ad Soyad, E-posta, **Telefon**, Şifre, Şifre Tekrar + the three
  consent checkboxes. Add **`phone`** (nullable text) to the `users` table. The register
  form has no company field; the tenant is auto-named from the full name and gets a unique
  auto-generated slug. Registered users are tenant **owners**, never platform admins.
- **Theme customizer removed:** the auto-opening `RightSidebar` panel is removed from the
  layout so it no longer appears after login.
- **Admin mode (uses existing `users.is_platform_admin`):** when the session user is a
  platform admin, the topbar shows a **"Yönetim"** button → navigates to `/admin`. In the
  admin area the sidebar switches to an **admin menu** (Tenant'lar, Kullanıcılar, Genel
  Ayarlar — placeholder pages this slice) and the button becomes **"Panele Geri Dön"**
  (→ `/dashboard`). `/admin/*` is gated to platform admins in middleware (non-admins
  redirected to `/dashboard`). Platform-admin status is set manually (seed/DB), not via
  registration.

---

## 5. Non-Goals (this design)

- Payment/billing/subscription (pricing is informational only).
- Real transactional email (forgot-password/contact email stubbed initially).
- Finalized legal copy (templates only; user supplies real text).
- The actual Velocity feature screens (suppliers/products/channels CRUD), settings/users/
  invitations CRUD — these come in their own subsystems using Velzon components.
- OAuth providers.

---

## 6. Testing

- **Slice 1:** `apps/web` builds green; existing `packages/*` tests stay green; a manual/
  automated smoke proving login → shell → tenant-scoped read (as in Foundation App).
- **Slice 2:** unit tests for the registration transaction (creates tenant+owner+consents;
  rejects when required consent missing) against Testcontainers; consent-record assertions;
  smoke of the register → signed-in flow.
