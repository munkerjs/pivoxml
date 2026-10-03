# Pivo Pazarlama Asistanı Implementation Plan

> Agentic workers: subagent-driven-development for independent plugin/UI/assets tasks; coordinator integrates DB/runtime and reviews.

**Goal:** Site bazlı veriye dayalı pazarlama önerileri ve onaylı kampanya yönetimi.
**Architecture:** RLS Postgres ledger + existing AI adapter + Velocity authenticated reports/campaign REST; no free-form executable generated code.
**Stack:** Next16/React19/Drizzle/Postgres/BullMQ/WP PHP.
**Spec:** docs/superpowers/specs/2026-10-01-growth-assistant-design.md

## Global constraints
Türkçe tema; tenant-bound queries; provider-neutral Gemini default; explicit action approval; price engine untouched; no emails/ads; no production calls or deployment until verified.

## Tasks
- [ ] 1. Plugin: authenticated growth report + idempotent campaign put/get/stop, safe shortcodes and targeted popup; tests for authorization, sanitation, expiration, deduplication.
- [ ] 2. DB/runtime: migration0150, site settings, leased runs, budget reservations, deterministic evidence, AI drafts, persisted history, daily scheduler, remote apply/stop; tests for budget/schema/foreign IDs and retries.
- [ ] 3. Panel: site selector and tabs, settings, run/recommendation grids, modal preview/edit, explicit generation/publication buttons, shortcode copy; typecheck and UI verification.
- [ ] 4. Image helper: reuse Gemini image generation with bounded prompt and usage capture, store asset; tests and budget integration.
- [ ] 5. Integration verification: scoped tests, tsc baseline comparison, PHP syntax/tests, migration local; cross-layer review fixes; plugin zip distribution ready, no automatic customer site install.

## Shared API
New apps/web/src/lib/growth/types.ts defines GrowthState/Settings/Proposal/Run/Signal/CampaignSpec. Server actions in dashboard/assistant/marketing/actions.ts: loadGrowthState(channelId), saveGrowthSettings(channelId,settings), analyzeGrowth(channelId), saveGrowthProposal(channelId,id,spec), applyGrowthProposal(channelId,id), stopGrowthProposal(channelId,id), generateGrowthImage(channelId,id). Actions return {ok:true,data?:GrowthState}|{ok:false,error:string}. UI imports only type from lib/growth/types.

Plugin: GET /velocity/v1/growth/report?from=YYYY-MM-DD&to=YYYY-MM-DD&page=N -> {products: report, sources:report, coupons:report, funnel: report, currency,timezone,observedAt}; page applies products, bounded cap client. GET/PUT /growth/campaigns/{uuid} and POST /growth/campaigns/{uuid}/stop. PUT spec {title,body,buttonText,url,imageUrl,kind:'banner'|'popup'|'products',audience:'all'|'cart',placement:'shortcode'|'site'|'product'|'cart',productIds:number[],couponCode,endsAt:ISO,enabled:true}. Response {id,spec,shortcode,stats:{views,clicks},active}. No arbitrary HTML. API auth manages_options with WP application password.
