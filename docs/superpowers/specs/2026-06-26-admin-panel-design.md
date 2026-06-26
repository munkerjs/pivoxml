# Admin Panel — System Settings, User Management, Dashboard — Design

**Date:** 2026-06-26
**Status:** Approved (design) — pending plan
**Builds on:** Velzon integration + admin mode (merged to `main`)

---

## 1. Context

The platform-admin area (`/admin/*`, gated to `users.is_platform_admin`) currently has
placeholder pages. This adds real functionality for the platform operator (not tenants):
**global system settings**, **user management**, and an **admin dashboard**. Tenant
management is intentionally out of scope this round (placeholder kept).

## 2. Data model + encryption (`packages/db`)

### `platform_settings` — global singleton

A single-row, **global** table (no `tenant_id`, no RLS). Columns:

- Site identity: `site_name` (text), `logo_url` (text), `contact_email` (text)
- Registration: `registration_open` (bool, default true), `require_email_verification` (bool, default false)
- Defaults: `default_locale` (text, default `tr`), `default_currency` (text, default `TRY`), `exchange_rate_source` (text, default `tcmb`)
- Secrets (encrypted at rest): `anthropic_api_key_enc` (text), `smtp_host` (text), `smtp_port` (int), `smtp_user` (text), `smtp_pass_enc` (text), `smtp_from` (text)
- `updated_at` timestamp

Singleton enforced by a fixed primary key (a constant uuid) — `getPlatformSettings`
creates the row on first access if missing.

### Encryption helper — `packages/db/src/crypto.ts`

AES-256-GCM using `ENCRYPTION_KEY` (32-byte, base64, from env). `encryptSecret(plain)` →
`iv:tag:ciphertext` base64 string; `decryptSecret(blob)` → plain. Used only server-side.

### Accessors — `packages/db/src/settings.ts`

- `getPlatformSettings()` → returns all non-secret fields + boolean flags
  `anthropicKeySet`, `smtpPassSet` (never returns plaintext secrets).
- `updatePlatformSettings(patch)` → merges a partial update; for secret fields, if the
  patch provides a non-empty value it is encrypted and stored, if empty/undefined the
  existing value is kept (so blank form fields don't wipe secrets).
- `getDecryptedSecret(field)` → server-only, returns plaintext for use by AI/SMTP later.

## 3. Admin screens (`apps/web`)

- **`/admin`** — Admin Dashboard: summary cards (tenant count, user count, platform-admin
  count, recent signups list). Server component reading counts via the admin db handle.
- **`/admin/users`** — User management: table of all users (email, name, platform-admin?,
  #memberships, joined). Action: toggle platform-admin. A platform admin cannot remove
  their own admin flag (guard against self-lockout).
- **`/admin/settings`** — System settings form in four sections (Site, Registration,
  Defaults, AI & SMTP). Secret fields render empty with a "kayıtlı/boş" hint; submitting
  blank keeps the stored secret. Save via a server action.
- **`/admin/tenants`** — stays a "yakında" placeholder.
- The admin sidebar menu: Dashboard, Tenant'lar (placeholder), Kullanıcılar, Genel Ayarlar.
  The topbar **Yönetim** button targets `/admin`.

## 4. Security / access

- Middleware already gates `/admin/*` to platform admins (non-admins → `/dashboard`).
- Every admin **server action** calls `requirePlatformAdmin()` (defense in depth):
  `await auth()`; if `!session.user.isPlatformAdmin` → throw. Located in
  `apps/web/src/lib/adminGuard.ts`.
- Secret values are never sent to the client; only "set/empty" flags.

## 5. Registration toggle integration

- `registerAction` (existing) reads `getPlatformSettings()`; if `registration_open` is
  false, it returns `{ ok: false, error: "Kayıt şu anda kapalı." }`. The `/register` page
  shows a closed-notice when registration is off.
- `require_email_verification` is stored but enforcement is deferred (no email yet) — it
  is a settable flag only this round.

## 6. Testing

- **Unit (Vitest, `packages/db`):** crypto encrypt→decrypt round-trip; wrong-key/blob
  failure returns null/throws. Settings repo: singleton create-on-read; secret encryption
  on update; blank-secret keeps existing; flags returned (not plaintext). Testcontainers
  for the settings repo.
- **Build + manual smoke (`apps/web`):** admin dashboard counts render; toggle a user's
  platform-admin; save settings; registration-closed blocks `/register`.

## 7. Non-Goals

- Tenant management screens (placeholder only).
- Real email sending / email verification enforcement (flag only).
- Per-tenant settings (this is platform-global only).
- Logo file upload storage (logo is a URL field this round).
