# Bulk SEO Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Execute tasks and review concrete outcomes without pausing between tasks.

**Goal:** Onaylı, maliyet kontrollü toplu SEO üretimi; düzenlenebilir prompt, kapsamlı seçim, kalıcı ilerleme ve WordPress mağaza davranışları.
**Architecture:** PostgreSQL authoritative plan/item/call records, tenant RLS; BullMQ short durable work stages and minute scheduler. Server actions expose paginated editor operations. Woo content writes verified by reads. Prompt/config/source snapshots frozen on approval.
**Tech Stack:** Next16/React19/TypeScript, Drizzle/Postgres, BullMQ, existing AI providers, WordPress PHP.
**Spec:** docs/superpowers/specs/2026-09-18-toplu-seo-ve-magaza-davranislari-design.md

## Global Constraints
- Turkish UI. Relative imports in workers; no client DB value imports.
- No paid AI execution or live deployment without operation authorization.
- Known web/db TS baseline31/7: compare before/after identities.
- Worktree /private/tmp/velocity-seo-worktree branch codex/bulk-seo-editor. Preserve original unpublish edits and reports.
- Separate owners: persistence/filter; UI; WordPress/price flag; coordinator engine/actions/integration.

## Task 1 — Persistence and filter contract
Files: packages/db/src/seo-types.ts, seo.ts, schema/seo.ts; migrations0143; index exports.
- [x] Define shared serializable field/mode/filter/config/plan/item contracts. Schema stores approved config, candidates snapshot, stages, targets, call reservations.
- [x] Write failing pure tests for `matchesSeoFilter` nested groups, Turkish casing, literal wildcard, empty HTML, manual union/exclusion, site-any/all semantics.
- [x] Implement validated filters and parameterized SQL pagination; `selectSeoProducts`, `listSeoPlans`, `getSeoPlan`, `createSeoPlan`, `approveSeoPlan`, `controlSeoPlan`, `claimSeoItem`, `updateSeoItem`, `reserveSeoCall`, `settleSeoCall` with tenant and CAS semantics.
- [x] Integration test repeated approval, reservation under contention and RLS; no cross-tenant rows.

## Task 2 — Generator and staged execution
Files: apps/web/src/lib/seo/{content,engine,queue,schedule}.ts; ai/generate.ts; worker/index.ts.
- [x] Red tests: selected field modes, supplier source handling, malformed output, conflicts, per-item timing, budget estimate missing tariff.
- [x] Keep `generateText` compatibility; add awaited usage callback and strict per-call output budget for SEO. Persist prepared/reserved call before provider access, unknown outcomes never blindly retry.
- [x] `runSeoItem(tenantId,itemId)` reads approved config, verifies snapshot conflicts, records generated content before sync. Per-target updates use Woo GET/PUT/GET and approved metadata only.
- [x] `scheduleSeoPlans()` dispatches due resumable item IDs. Pause/cancel gates each external side effect; recovery never regenerates persisted output.
- [x] Run pure and simulated provider/site workflow tests. No paid calls.

## Task 3 — Actions, editor, preview and reporting
Files: apps/web/src/app/(with-layout)/marketing/seo-editor/{page,actions,SeoEditor}.tsx/ts; navigation.
- [x] Actions enforce tenant and module checks; prompt/template save, candidates pagination, SKU resolution, plan preview/approval/control/detail/report.
- [x] UI supports nested filters, manual selection/list IDs, exclusion, per-field mode, supplier option, analysis option, prompt editor, schedule, budget and immutable approval summary.
- [x] Poll persisted counters; separate generated/site-verified/failed counts. Show item diff, errors, known/reserved costs and retry stage. CSV escape formulas.
- [x] Test actions fail closed on malformed config, no model/rate, stale plan and cross-tenant lookup. Build UI.

## Task 4 — WordPress and out-of-stock price setting
Files: wordpress plugin/theme, packages/db/src/msc.ts + MSC schema/migration0144, MSC forms and publish metadata.
- [x] Tests for price flag off/on and stock transition, preserved JSONLD/get_price, prompt store targeting.
- [x] Product pricing tab boolean appears when stock unavailable; persists independently of feed, sync propagates flag-only changes. Plugin changes display only; actual price untouched.
- [x] Update default AI prompt and old default migration, respect customized prompt, omit visible price in prompt when hidden. Theme fallback same policy.
- [x] PHP syntax, supported frontend render tests, version release zip; no remote installation.

## Task 5 — Integration and review
- [x] Add migrations to journal in order; inspect schema exports and cross-module contracts.
- [x] Run targeted tests, tsc compare, Next build, PHP lint.
- [x] Independent spec/correctness review; fix findings and retest affected paths.
- [x] Document user operation flow, limitations, deployment prerequisite of plugin install and queue checks. No actual AI plans auto-started.

## Execution ledger
- Initial ruling: implement in separate worktree to preserve unrelated pending production bugfix.
- Initial ruling: admin-editable means tenant-authorized panel settings, never public prompt/secret exposure.
- Initial ruling: existing source context can identify explicit contradictions; ambiguous facts cause review, not fabricated resolution.

## Final verification — 2026-09-18
- Web: 51 targeted tests pass; DB: 21 tests pass, including 10 temporary-PostgreSQL integration tests.
- TypeScript: existing web31/db7 diagnostics, no new diagnostic identities.
- Next production build passes; local Redis unavailable during build emits connection warnings but build exits0.
- PHP8.2 behavior tests and all plugin/theme syntax checks pass; release ZIP contents match sources.
- Independent final review approved after field eligibility, immutable schedule and named selector fixes.
- Usage/deployment notes: docs/toplu-seo-editoru.md. No paid AI calls or production deployment.
- Live Woo/Elementor browser acceptance remains a deployment follow-up; no live behavior claim.
