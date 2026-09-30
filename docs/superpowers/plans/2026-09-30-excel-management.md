# Excel Management Implementation Plan
> Execute using superpowers:subagent-driven-development; independent parser/UI/integration tasks with root DB/actions coordination and final review.
**Goal:** Ürünler altında Excel tekliflerini güvenli yükleme/onay, fiyatlandırma ve sipariş kotasıyla yönetmek.
**Architecture:** Tenant RLS profiles/imports/offers ledger. XML fields remain unchanged; temporary Woo publication overlay. Server-stored preview protects against client tampering; transaction locks/version checks approval.
**Tech Stack:** Next16/React19/Drizzle/Postgres/BullMQ, existing DataGrid/Modal.
**Spec:** docs/superpowers/specs/2026-09-30-excel-management.md
## Constraints
Turkish UI. Relative imports in worker modules. No live supplier requests. No deployment in this implementation turn. No unrelated AGENTS.md/reports staging. Preserve 28 web / 5 DB TS baseline.
## Tasks
- [x] Parser + pure rules: apps/web/src/lib/excelManagement/{types,parse,rules}.ts and tests; CP1254 semicolon sample, XLSX ZIP limits, text identifiers, no eval/formulas; raw sheet preview and column mapping.
- [x] Persistence + server operations: packages/db/src/excel-management.ts, schema/excel-management.ts, migration0149; profiles/import snapshots/offers/order ledger and RLS. Dedup file hashes; locks; strict input validation; tenant-safe matching. Server actions under msc/excel.
- [x] UI: msc/excel/page.tsx, ExcelManagement.tsx and nav link. Tabs active/profiles/history; profile modal; import wizard mapping/rows preview/approval; export and pricing modal.
- [x] Runtime: overlay in publishCore/publishOne; debit integration in manual-stock order transaction; expiry cron; Woo checkout constraints. Add integration tests to preserve original paths and ledger idempotency.
- [x] Verification: targeted unit/integration, migration rollback on local DB, tsc baseline, web build, adversarial review, fix findings. No UI success claims until build and relevant interactions checked.
## Rulings
- One profile binds one site, simplifying stock allocation; multiple profiles may exist but overlapping active product/site offers rejected.
- Conservative default expiry24h editable; expired/safety offers block fallback; explicit ending returns XML current state.
- Missing prices use current MSC cost by explicit profile selection. No arbitrary guessed costs.

## Verification / final review
- 62 targeted web tests passed (parser, XLSX export, pricing, runtime, publish races, order attribution/date).
- 8 real PostgreSQL transaction integration tests + 5 pure DB tests passed in a disposable localhost database after full migrations.
- 12 network-isolated PHP assertions and all 60 plugin PHP file lint checks passed.
- Web production build passed; tsc remains web28/db5 existing errors.
- UI fixture desktop/mobile and matchedSku mapping reviewed. Actual browser file chooser tool did not grant access, so no authenticated end-to-end upload claim; parser ran actual 1,127-row supplied CSV.
- Adversarial review fixed preview token, post-file sales accounting, immutable offer ending, duplicate/missing rows, supplier scope, FX overrides, same-revision stock restoration and actual site-tax/discount pricing preview.
- User steering added dynamic matchField sku/barcode/matchedSku and Excel badges in product grids/details with mscId link filter.
- Not deployed. WordPress positive offer stock requires packaged 0.54.0 on a classic checkout site; live Woo concurrent order acceptance remains a rollout check. No supplier XML or live AI API requests made.
