# Independent checkout contracts
Approved: editable Velocity templates separate from public pages; checkout personalization and immutable order copies. Public pages edited by user, never by migration.

1. Add private option store + one-time migration from tokenized page, then latest tokenized revision, then existing default. Store provenance/version. No public-page read after initialization.
2. Add Velocity → Sözleşmeler editor for both documents, nonce/capability checks, HTML sanitation and supported-token validation; seller settings remain existing store settings.
3. Route checkout preview to private store. Match billing/shipping variable vocabulary, escape text substitutions. No arbitrary shortcodes in private templates.
4. Freeze templates and order variables on order creation; render with assigned order number, persist immutable document metadata. Emails reuse frozen documents; legacy orders only reuse existing archives (never fabricate past acceptance).
5. Regression tests: migration idempotence, public revision independence, invalid tokens, XSS, checkout/shipping, immutable email copies after template/order edits; PHP7.4 lint and isolated WordPress browser QA.
6. Build version0.58.0 ZIP, check active jobs, deploy main, verify CI and live package. User installs plugin on shops; public site text untouched.

Implementation and validation complete. Independent review findings (checkout retry snapshots and optional shipping fallback) fixed and regression tested. Publication verification pending.
