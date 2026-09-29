# Senkronizasyon Takibi Implementation Plan

**Goal:** Kontrol Paneli altında site bazında XML okuma, bekleyen değişiklikler, aktif gönderimler ve ürün geçmişini ortak temayla göstermek.
**Architecture:** Tenant scoped PostgreSQL read model + transient Redis worker telemetry + independent dashboard page. Existing SiteDetail remains unchanged. Observation failures must never break price/stock synchronization.
**Tech Stack:** Next.js, React, shared DataGrid/Offcanvas, Drizzle/PostgreSQL, Redis.
**Spec:** User approved this conversation's design and delegated visual decisions; site detail explicitly excluded.

## Constraints
- No supplier XML request or site write from monitoring page.
- Null historical timestamps remain unknown; do not infer success from updated_at or an empty queue.
- Countdown is next scheduler check, not a promised product completion time.
- Tenant and channel authorization on every action; client DB imports type-only.
- Distinguish processed, sent, failed, awaiting confirmation, inactive and no pending change.

## Work
- [x] DB: sync-monitor.ts with site summary, paginated product state, history, target counts; RLS/filter tests on disposable PostgreSQL.
- [x] Worker: syncMonitor telemetry module records uniquely keyed per-invocation/channel state and exact outgoing batch products; heartbeat + stale detection. Instrument shared syncManyPublished plus scheduler tick, without changing send decisions.
- [x] UI: dashboard/synchronization page, Monitor, authenticated actions and dashboard nav group. Shared grid filtering/sorting, site context reset, product drawer, live polling/error handling.
- [x] Verification: new tests, web/db tsc baseline, production build, review changed send code for preserved control flow. No deploy until checks and active queue guard pass.

## Verification cases
- Another tenant/channel cannot read products/history.
- Pending priming honors disabled fields, errors show retry eligibility; no log is unknown.
- Concurrent telemetry run IDs cannot overwrite each other; expired heartbeat is interrupted, not active.
- Scheduler stale status never exposes a false countdown.
- Monitor and grid requests ignore previous site responses.

## Results
21 web tests and 5 PostgreSQL integration tests pass. Web tsc retains 28 baseline errors, DB retains 5. Next production build passes; root turbo build remains blocked by existing DB type errors. Actual UI rendered with fixture data: filter and history drawer verified; 390px viewport scrollWidth equals clientWidth. No supplier request, site synchronization or deployment triggered.
