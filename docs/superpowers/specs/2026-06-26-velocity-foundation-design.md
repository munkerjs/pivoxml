# Velocity — Foundation (Subsystem 0) Design

**Date:** 2026-06-26
**Status:** Approved (design) — pending implementation plan
**Author:** Brainstorming session

---

## 1. Context

Velocity is a multi-supplier e-commerce orchestration platform. It ingests product
data from N suppliers via XML/FTP feeds, normalizes and de-duplicates them into
canonical **Master Stock Cards (MSC)**, applies pricing strategies and profit
margins, and pushes products to multiple sales channels (WooCommerce, Shopify,
Smartstore).

The original system was built as a .NET Core / Smartstore module. This project is a
ground-up rebuild on a JavaScript/TypeScript stack. In the new architecture
**Smartstore is demoted to just another sync target channel** — it is no longer the
host platform.

The full platform is decomposed into independent subsystems, each going through its
own design → plan → implementation cycle:

| # | Subsystem | Depends on |
|---|-----------|-----------|
| **0** | **Platform Foundation** (this document) | — |
| 1 | Supplier & XML Import | 0 |
| 2 | Rule Engine | 0, 1 |
| 3 | Product Matching | 0, 1 |
| 4 | Master Stock Card & Pricing | 0, 3 |
| 5 | Channel Connectors & Sync | 0, 4 |

This document covers **Subsystem 0 only**. It establishes the scaffolding everything
else is built on. Subsystem-specific tables, screens, and jobs are defined in their
own specs.

---

## 2. Platform-wide Technology Decisions

These decisions were made during brainstorming and apply to the whole platform:

- **Product model:** Multi-tenant SaaS (sold to multiple customers).
- **Tenant isolation:** Single database, row-level `tenant_id` + PostgreSQL RLS.
- **Onboarding (Foundation phase):** Invite/provision-based tenant creation. Self-serve
  signup and billing are **deferred** to a later phase.
- **Roles:** 4 fixed tenant roles — `owner`, `admin`, `operator`, `viewer` — plus a
  platform-level **Super Admin** (the operator of Velocity).
- **Runtime shape:** Next.js (panel + API) + a **separate Node worker** for heavy/long
  background work. Self-hosted on a VPS (not serverless).
- **Datastores:** PostgreSQL (primary), Redis (queue + cache), Elasticsearch (used by
  the Product Matching subsystem for fuzzy search).
- **Monorepo:** Turborepo + pnpm.
- **ORM:** Drizzle.
- **Panel UI:** Next.js App Router + Tailwind + shadcn/ui. **AG Grid (Community)** for
  data tables (100K+ rows, server-side row model).
- **Queue/scheduler:** BullMQ (Redis) — replaces .NET `ITask`.
- **Auth:** Self-hosted Auth.js (NextAuth v5) + Drizzle adapter.
- **AI:** Anthropic Claude (used by Matching / categorization later).
- **Language:** Turkish primary, i18n-ready.
- **Tenant addressing:** Path-based — `/t/[tenantSlug]/...` (no wildcard DNS/cert).

---

## 3. Goals & Non-Goals (Foundation scope)

### Goals

- Monorepo scaffolding with shared packages.
- Core data model: tenants, users, memberships (roles), invitations, Auth.js tables,
  audit logs, job-run tracking.
- Two-layer tenant isolation (application-level scoped client + DB-level RLS) with
  tests proving isolation.
- Authentication (email+password), session carrying active tenant + role, tenant
  switcher, path-based tenant resolution middleware.
- RBAC helpers (role→permission map, server guards, UI gating).
- Platform Super Admin area (provision/suspend tenants, view users).
- Background job infrastructure: queue definitions, tenant-aware job execution,
  `job_runs` tracking, repeatable-job mechanism.
- Panel shell: layout, left nav, top bar (tenant switcher, user menu), placeholder
  routes for future subsystems, settings (users & invitations).
- Cross-cutting: secret encryption helper, structured logging, audit logging, error
  handling conventions, test harness.

### Non-Goals (explicitly deferred)

- Self-serve signup, billing, subscription plans, usage limits.
- OAuth providers (adapter will be ready; only credentials enabled now).
- Granular per-resource RBAC (4 fixed roles for now).
- Any subsystem-specific tables/screens/jobs (suppliers, feeds, rules, matching, MSC,
  channels).
- Analytics/dashboard content (placeholder only).
- Per-tenant rate limiting / job grouping (noted for later, YAGNI now).

---

## 4. Monorepo Layout

```
velocity/
├─ apps/
│  ├─ web/                 # Next.js (App Router): panel + API routes + Auth.js
│  └─ worker/              # Node service: BullMQ consumers + scheduler
├─ packages/
│  ├─ db/                  # Drizzle schema, migrations, tenant-scoped client
│  ├─ core/               # Framework-agnostic business logic & domain types
│  ├─ jobs/               # BullMQ queue + job type definitions (shared)
│  ├─ auth/               # Auth.js config, session, RBAC helpers
│  └─ ui/                 # Shared shadcn/ui components, theme
├─ docker-compose.yml      # Postgres + Redis + Elasticsearch (local & VPS)
├─ turbo.json
└─ pnpm-workspace.yaml
```

**Principle:** `web` and `worker` both import `core` + `db` + `jobs`. Business logic
lives in `core`, framework-agnostic, so an import (or any operation) can run from the
API (manual trigger) and the worker (scheduled) using the same code. Connectors,
matching, etc. become modules under `core` in later subsystems.

---

## 5. Data Model Foundation

Foundation creates **only platform-wide tables**. Each subsystem adds its own later.

| Table | Purpose |
|-------|---------|
| `tenants` | Tenant (id, name, slug, status, settings jsonb, timestamps) |
| `users` | Global users (id, email, password_hash, name, is_platform_admin) |
| `memberships` | user ↔ tenant + `role` enum (owner/admin/operator/viewer), status |
| `invitations` | tenant_id, email, role, token, expires_at, invited_by, accepted_at |
| `sessions` / `accounts` / `verification_tokens` | Auth.js adapter tables |
| `audit_logs` | tenant_id, user_id, action, entity, entity_id, meta jsonb, created_at |
| `job_runs` | tenant_id, type, status, started_at, finished_at, stats jsonb, error |

Notes:
- A user can belong to multiple tenants via `memberships`. The active tenant is carried
  in the session.
- `job_runs` is the base for background-job observability; subsystems (e.g. import
  sessions) extend the concept with their own detail tables but reference the same run.

---

## 6. Tenant Isolation — Two-Layer Defense

1. **Application layer.** `packages/db` exposes a **tenant-scoped client**:
   `getDb(tenantId)`. All tenant-owned queries go through it; the `tenant_id` filter is
   guaranteed by convention and enforced by tests.
2. **Database layer (safety net).** Every tenant-owned table has a **PostgreSQL RLS**
   policy. Each transaction sets `SET LOCAL app.current_tenant_id = '<uuid>'`; the policy
   is `USING (tenant_id = current_setting('app.current_tenant_id')::uuid)`. Even if app
   code forgets a filter, the DB prevents cross-tenant leakage. Worker jobs set the same
   context before running.

> Connection pooling note: with PgBouncer in transaction mode, `SET LOCAL` inside an
> explicit transaction is the correct scope. The db client wraps tenant-scoped work in a
> transaction that sets the GUC first.

This closes the "tenant A sees tenant B's product/price" class of bugs in both code and
DB. **RLS isolation tests are a required deliverable** (see §11).

---

## 7. Auth / Session / RBAC

Auth.js (NextAuth v5) + Drizzle adapter, centralized in `packages/auth`.

- **Login:** Email + password (Credentials provider, Argon2 hash). OAuth (e.g. Google)
  later — adapter ready, only credentials enabled now.
- **Session contents:** `userId`, `isPlatformAdmin`, and active-tenant context
  (`activeTenantId` + `role`). Multi-tenant users switch active tenant via the tenant
  switcher; the session updates.
- **Active tenant resolution:** Path-based `/t/[tenantSlug]/...`. Middleware resolves the
  active tenant; if the user has no membership in it → 403.
- **RBAC:** Static role→permission map in `packages/auth`. Helpers:
  - `requireRole(['owner','admin'])` — server action / API route guard.
  - `can(role, 'channel:publish')` — semantic permission check for UI gating + server
    enforcement.
- **Two authority levels:** Platform Super Admin area (`/admin`) — create/suspend
  tenants, view users. Tenant roles are scoped to the tenant panel.
- **Security chain (defense in depth):** middleware (auth + tenant resolution) → server
  guard (`requireRole`) → DB RLS (`tenant_id`). Three layers; if one is missed another
  holds.

---

## 8. Background Job Infrastructure

BullMQ (Redis) replaces .NET `ITask`. `packages/jobs` defines queues and job types;
`web` enqueues, `worker` processes.

- **Queues (initial skeleton):** `xml-import`, `matching`, `recalc`, `channel-sync`.
  Each subsystem adds its job types onto this infra.
- **Scheduled jobs:** BullMQ repeatable jobs (cron-like). Per-feed scheduling is defined
  in the XML Import subsystem; Foundation only builds the mechanism.
- **Tenant-aware execution:** Every job payload carries `tenantId`. Before running, the
  worker sets the tenant context (`SET LOCAL` for RLS), opens a `job_runs` record, and
  writes status/stats/error on completion — giving the panel run observability
  ("last import 3 min ago, 1,240 products, 12s").
- **Concurrency & isolation:** Configurable worker concurrency; per-queue concurrency so
  heavy feeds don't block others. Per-tenant rate/grouping is noted for later (YAGNI now).
- **Error handling:** Automatic retry (exponential backoff); failed jobs visible in
  `job_runs` + audit log. If the worker crashes, jobs persist in Redis and resume on
  restart.

---

## 9. Panel Shell

Foundation builds the **skeleton only**; content screens are filled by later subsystems.

- **Layout:** Left nav + top bar (tenant switcher, user menu). shadcn/ui + Tailwind.
- **Route skeleton:**
  - `/t/[slug]/dashboard` — placeholder (Analytics later)
  - `/t/[slug]/suppliers`, `/imports` — filled by XML Import subsystem
  - `/t/[slug]/rules`, `/matching`, `/products`, `/channels` — placeholder nav entries
  - `/t/[slug]/settings` — tenant settings, users & invitations, roles
  - `/admin/*` — platform Super Admin area
- **State management:** Server Components first; client-side TanStack Query
  (mutations/optimistic) and **AG Grid** for data tables.
- **Empty states:** Each placeholder screen ships with a "module coming soon / do X
  first" guide so the panel is navigable from day one.

---

## 10. Cross-Cutting Concerns

- **Secret encryption:** Connector credentials (API keys, tokens) stored **encrypted**
  in DB (AES-256-GCM, key in env). Foundation provides the encryption helper; connectors
  consume it.
- **Logging:** Structured logging (pino). All sensitive operations → `audit_logs`. Job
  failures → `job_runs` + retry.
- **Error handling:** Consistent error types in `core`; API/server-action boundary maps
  them to safe responses; never leak cross-tenant data in errors.

---

## 11. Testing Strategy

- **Unit (Vitest):** `core` business logic, RBAC role→permission map, encryption helper.
- **RLS isolation tests (required):** Postgres via Testcontainers; tests prove a tenant
  cannot read/write another tenant's rows even with a "forgotten" filter. This is a
  gating deliverable for Foundation.
- **E2E smoke (Playwright):** login + tenant switch + reach a placeholder screen.

---

## 12. Open Items / Deferred

- Self-serve signup, billing, plans, usage limits.
- OAuth providers.
- Granular RBAC.
- Per-tenant job rate limiting / grouping.
- Analytics/dashboard content.
- Subsystem-specific schema/screens/jobs (covered in their own specs).
