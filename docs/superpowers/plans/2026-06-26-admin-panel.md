# Admin Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the platform-admin panel: global system settings (with encrypted secrets), user management, and an admin dashboard.

**Architecture:** A global singleton `platform_settings` table in `@velocity/db` with an AES-256-GCM secret helper and a settings repo (unit-tested). Admin screens under `app/(with-layout)/admin/*` reuse the Velzon shell + admin menu; every admin server action is guarded by `requirePlatformAdmin`. Registration honors the `registration_open` setting.

**Tech Stack:** Next 16 (App Router, server actions), Drizzle + Postgres, node:crypto (AES-256-GCM), Auth.js v5, Vitest + Testcontainers.

**Spec:** `docs/superpowers/specs/2026-06-26-admin-panel-design.md`. **Pre-req:** infra up, DB migrated/seeded, `boss@acme.com` is platform admin.

---

## File map

| File | Responsibility |
|------|----------------|
| `packages/db/src/crypto.ts` | `encryptSecret` / `decryptSecret` (AES-256-GCM) |
| `packages/db/src/schema/foundation.ts` | `platform_settings` table |
| `packages/db/src/settings.ts` | `getPlatformSettings` / `updatePlatformSettings` / `getDecryptedSecret` |
| `packages/db/src/index.ts` | export crypto + settings |
| `packages/db/test/crypto.test.ts`, `settings.test.ts` | unit tests |
| `apps/web/src/lib/adminGuard.ts` | `requirePlatformAdmin()` |
| `apps/web/src/app/(with-layout)/admin/page.tsx` | admin dashboard |
| `apps/web/src/app/(with-layout)/admin/users/page.tsx` + `actions.ts` | user mgmt + toggle |
| `apps/web/src/app/(with-layout)/admin/settings/page.tsx` + `actions.ts` | settings form + save |
| `apps/web/src/app/(auth)/register/actions.ts`, `register/page.tsx` | registration toggle |
| `apps/web/src/layouts/Layouts/LayoutMenuData.tsx`, `components/layout/AdminToggleButton.tsx` | menu + button |

---

## Task 1: Encryption helper (TDD)

**Files:** `packages/db/src/crypto.ts`, `packages/db/test/crypto.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// packages/db/test/crypto.test.ts
import { beforeAll, expect, test } from "vitest";

beforeAll(() => {
  // 32 bytes, base64
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
});

test("encrypt then decrypt round-trips", async () => {
  const { encryptSecret, decryptSecret } = await import("../src/crypto");
  const blob = encryptSecret("sk-secret-123");
  expect(blob).not.toContain("sk-secret-123");
  expect(decryptSecret(blob)).toBe("sk-secret-123");
});

test("each encryption uses a fresh IV (different ciphertext)", async () => {
  const { encryptSecret } = await import("../src/crypto");
  expect(encryptSecret("x")).not.toBe(encryptSecret("x"));
});

test("tampered blob fails to decrypt", async () => {
  const { encryptSecret, decryptSecret } = await import("../src/crypto");
  const blob = encryptSecret("hello");
  const parts = blob.split(":");
  parts[2] = Buffer.from("tampered").toString("base64");
  expect(() => decryptSecret(parts.join(":"))).toThrow();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @velocity/db test crypto`
Expected: FAIL — cannot find module `../src/crypto`.

- [ ] **Step 3: Implement `packages/db/src/crypto.ts`**

```ts
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY;
  if (!k) throw new Error("ENCRYPTION_KEY is not set");
  const buf = Buffer.from(k, "base64");
  if (buf.length !== 32) throw new Error("ENCRYPTION_KEY must decode to 32 bytes (base64)");
  return buf;
}

/** AES-256-GCM. Returns "ivB64:tagB64:ciphertextB64". */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), ct.toString("base64")].join(":");
}

export function decryptSecret(blob: string): string {
  const [ivB, tagB, ctB] = blob.split(":");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivB, "base64"));
  decipher.setAuthTag(Buffer.from(tagB, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ctB, "base64")), decipher.final()]).toString("utf8");
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @velocity/db test crypto`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/crypto.ts packages/db/test/crypto.test.ts
git commit -m "feat(db): add AES-256-GCM secret encryption helper"
```

---

## Task 2: `platform_settings` schema + migration

**Files:** `packages/db/src/schema/foundation.ts`

- [ ] **Step 1: Add `integer` to the pg-core import**

Change the top import in `foundation.ts` to include `integer`:

```ts
import {
  pgTable, uuid, text, timestamp, jsonb, boolean, integer, pgEnum, uniqueIndex, index,
} from "drizzle-orm/pg-core";
```

- [ ] **Step 2: Append the `platform_settings` table**

```ts
export const platformSettings = pgTable("platform_settings", {
  id: uuid("id").primaryKey(),
  siteName: text("site_name").notNull().default("Velocity"),
  logoUrl: text("logo_url"),
  contactEmail: text("contact_email"),
  registrationOpen: boolean("registration_open").notNull().default(true),
  requireEmailVerification: boolean("require_email_verification").notNull().default(false),
  defaultLocale: text("default_locale").notNull().default("tr"),
  defaultCurrency: text("default_currency").notNull().default("TRY"),
  exchangeRateSource: text("exchange_rate_source").notNull().default("tcmb"),
  anthropicApiKeyEnc: text("anthropic_api_key_enc"),
  smtpHost: text("smtp_host"),
  smtpPort: integer("smtp_port"),
  smtpUser: text("smtp_user"),
  smtpPassEnc: text("smtp_pass_enc"),
  smtpFrom: text("smtp_from"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
```

> Global singleton (no `tenant_id`, no RLS) — only platform admins access it (enforced in the app layer).

- [ ] **Step 3: Generate + apply migration**

Run:
```bash
pnpm --filter @velocity/db generate
DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db migrate
```
Expected: new `0002_*.sql` with `platform_settings`; `migrations applied`.

- [ ] **Step 4: Commit**

```bash
git add packages/db/src/schema/foundation.ts packages/db/migrations
git commit -m "feat(db): add platform_settings singleton table"
```

---

## Task 3: Settings repo (TDD)

**Files:** `packages/db/src/settings.ts`, `packages/db/src/index.ts`, `packages/db/test/settings.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// packages/db/test/settings.test.ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  h = await startTestDb();
}, 120_000);
afterAll(async () => { await h.stop(); });

test("getPlatformSettings creates the singleton with defaults", async () => {
  const { getPlatformSettings } = await import("../src/settings");
  const s = await getPlatformSettings(h.db);
  expect(s.siteName).toBe("Velocity");
  expect(s.registrationOpen).toBe(true);
  expect(s.defaultCurrency).toBe("TRY");
  expect(s.anthropicKeySet).toBe(false);
});

test("update stores plain fields and encrypts secrets; flags reflect it", async () => {
  const { updatePlatformSettings, getPlatformSettings, getDecryptedSecret } = await import("../src/settings");
  await updatePlatformSettings({ siteName: "Velocity Co", registrationOpen: false, anthropicApiKey: "sk-abc" }, h.db);
  const s = await getPlatformSettings(h.db);
  expect(s.siteName).toBe("Velocity Co");
  expect(s.registrationOpen).toBe(false);
  expect(s.anthropicKeySet).toBe(true);
  expect(await getDecryptedSecret("anthropicApiKey", h.db)).toBe("sk-abc");
});

test("blank secret keeps the existing one", async () => {
  const { updatePlatformSettings, getDecryptedSecret } = await import("../src/settings");
  await updatePlatformSettings({ anthropicApiKey: "" }, h.db);
  expect(await getDecryptedSecret("anthropicApiKey", h.db)).toBe("sk-abc");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @velocity/db test settings`
Expected: FAIL — cannot find module `../src/settings`.

- [ ] **Step 3: Implement `packages/db/src/settings.ts`**

```ts
import { eq } from "drizzle-orm";
import { getDb, type Database } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";

const SINGLETON_ID = "00000000-0000-0000-0000-000000000001";

export interface PlatformSettingsView {
  siteName: string;
  logoUrl: string | null;
  contactEmail: string | null;
  registrationOpen: boolean;
  requireEmailVerification: boolean;
  defaultLocale: string;
  defaultCurrency: string;
  exchangeRateSource: string;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  smtpFrom: string | null;
  anthropicKeySet: boolean;
  smtpPassSet: boolean;
}

export interface PlatformSettingsPatch {
  siteName?: string;
  logoUrl?: string | null;
  contactEmail?: string | null;
  registrationOpen?: boolean;
  requireEmailVerification?: boolean;
  defaultLocale?: string;
  defaultCurrency?: string;
  exchangeRateSource?: string;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpUser?: string | null;
  smtpFrom?: string | null;
  anthropicApiKey?: string; // plaintext; empty/undefined keeps existing
  smtpPass?: string;
}

async function ensureRow(db: Database) {
  const found = await db.query.platformSettings.findFirst({
    where: eq(schema.platformSettings.id, SINGLETON_ID),
  });
  if (found) return found;
  const [created] = await db
    .insert(schema.platformSettings)
    .values({ id: SINGLETON_ID })
    .returning();
  return created;
}

export async function getPlatformSettings(db: Database = getDb()): Promise<PlatformSettingsView> {
  const r = await ensureRow(db);
  return {
    siteName: r.siteName,
    logoUrl: r.logoUrl,
    contactEmail: r.contactEmail,
    registrationOpen: r.registrationOpen,
    requireEmailVerification: r.requireEmailVerification,
    defaultLocale: r.defaultLocale,
    defaultCurrency: r.defaultCurrency,
    exchangeRateSource: r.exchangeRateSource,
    smtpHost: r.smtpHost,
    smtpPort: r.smtpPort,
    smtpUser: r.smtpUser,
    smtpFrom: r.smtpFrom,
    anthropicKeySet: !!r.anthropicApiKeyEnc,
    smtpPassSet: !!r.smtpPassEnc,
  };
}

export async function updatePlatformSettings(
  patch: PlatformSettingsPatch,
  db: Database = getDb(),
): Promise<void> {
  await ensureRow(db);
  const set: Record<string, unknown> = { updatedAt: new Date() };
  const plain: (keyof PlatformSettingsPatch)[] = [
    "siteName", "logoUrl", "contactEmail", "registrationOpen", "requireEmailVerification",
    "defaultLocale", "defaultCurrency", "exchangeRateSource",
    "smtpHost", "smtpPort", "smtpUser", "smtpFrom",
  ];
  for (const f of plain) if (patch[f] !== undefined) set[f] = patch[f];
  if (patch.anthropicApiKey) set.anthropicApiKeyEnc = encryptSecret(patch.anthropicApiKey);
  if (patch.smtpPass) set.smtpPassEnc = encryptSecret(patch.smtpPass);
  await db.update(schema.platformSettings).set(set).where(eq(schema.platformSettings.id, SINGLETON_ID));
}

export async function getDecryptedSecret(
  field: "anthropicApiKey" | "smtpPass",
  db: Database = getDb(),
): Promise<string | null> {
  const r = await ensureRow(db);
  const enc = field === "anthropicApiKey" ? r.anthropicApiKeyEnc : r.smtpPassEnc;
  return enc ? decryptSecret(enc) : null;
}
```

- [ ] **Step 4: Export from `packages/db/src/index.ts`**

Append:

```ts
export { encryptSecret, decryptSecret } from "./crypto";
export {
  getPlatformSettings, updatePlatformSettings, getDecryptedSecret,
} from "./settings";
export type { PlatformSettingsView, PlatformSettingsPatch } from "./settings";
```

- [ ] **Step 5: Run tests + type-check**

Run: `pnpm --filter @velocity/db test settings && pnpm --filter @velocity/db build`
Expected: PASS (3 tests) + clean type-check.

- [ ] **Step 6: Commit**

```bash
git add packages/db/src/settings.ts packages/db/src/index.ts packages/db/test/settings.test.ts
git commit -m "feat(db): platform settings repo (singleton, encrypted secrets)"
```

---

## Task 4: `requirePlatformAdmin` guard

**Files:** `apps/web/src/lib/adminGuard.ts`; set `ENCRYPTION_KEY` in dev env.

- [ ] **Step 1: Create the guard**

```ts
// apps/web/src/lib/adminGuard.ts
import { auth } from "@/auth";

export interface AdminSession {
  userId: string;
  email: string;
}

/** Throws unless the current session user is a platform admin. */
export async function requirePlatformAdmin(): Promise<AdminSession> {
  const session = await auth();
  const user = session?.user as { id?: string; email?: string; isPlatformAdmin?: boolean } | undefined;
  if (!user?.isPlatformAdmin) throw new Error("FORBIDDEN");
  return { userId: user.id ?? "", email: user.email ?? "" };
}
```

- [ ] **Step 2: Add `ENCRYPTION_KEY` to `apps/web/.env.local`**

Run:
```bash
printf '\nENCRYPTION_KEY=%s\n' "$(openssl rand -base64 32)" >> apps/web/.env.local
grep -c ENCRYPTION_KEY apps/web/.env.local
```
Expected: prints `1` (key appended).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/adminGuard.ts
git commit -m "feat(web): add requirePlatformAdmin server guard"
```

---

## Task 5: Admin dashboard (`/admin`)

**Files:** `apps/web/src/app/(with-layout)/admin/page.tsx`

- [ ] **Step 1: Create the dashboard page**

```tsx
import { getDb, schema } from "@velocity/db";
import { count, desc, eq } from "drizzle-orm";
import PageHeader from "@/components/layout/PageHeader";

export default async function AdminDashboardPage() {
  const db = getDb();
  const [{ value: tenantCount }] = await db.select({ value: count() }).from(schema.tenants);
  const [{ value: userCount }] = await db.select({ value: count() }).from(schema.users);
  const [{ value: adminCount }] = await db
    .select({ value: count() })
    .from(schema.users)
    .where(eq(schema.users.isPlatformAdmin, true));
  const recent = await db
    .select({ email: schema.users.email, createdAt: schema.users.createdAt })
    .from(schema.users)
    .orderBy(desc(schema.users.createdAt))
    .limit(5);

  const cards = [
    { label: "Tenant", value: tenantCount, icon: "ri-building-2-line" },
    { label: "Kullanıcı", value: userCount, icon: "ri-team-line" },
    { label: "Platform Admin", value: adminCount, icon: "ri-shield-user-line" },
  ];

  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Yönetim Paneli" parent="Yönetim" parentHref="/admin" />
        <div className="row">
          {cards.map((c) => (
            <div className="col-md-4" key={c.label}>
              <div className="card">
                <div className="card-body d-flex align-items-center">
                  <i className={`${c.icon} fs-1 text-primary me-3`}></i>
                  <div>
                    <div className="fs-3 fw-bold">{c.value}</div>
                    <div className="text-muted">{c.label}</div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-header"><h5 className="mb-0">Son Kayıtlar</h5></div>
          <div className="card-body">
            <ul className="list-unstyled mb-0">
              {recent.map((r, i) => (
                <li key={i} className="d-flex justify-content-between py-1 border-bottom">
                  <span>{r.email}</span>
                  <span className="text-muted">{new Date(r.createdAt).toLocaleString("tr-TR")}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — `/admin` route present.

- [ ] **Step 3: Commit**

```bash
git add "apps/web/src/app/(with-layout)/admin/page.tsx"
git commit -m "feat(web): admin dashboard with summary cards"
```

---

## Task 6: User management (`/admin/users`)

**Files:** `apps/web/src/app/(with-layout)/admin/users/actions.ts`, `apps/web/src/app/(with-layout)/admin/users/page.tsx`

- [ ] **Step 1: Create the toggle action**

```ts
// apps/web/src/app/(with-layout)/admin/users/actions.ts
"use server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@velocity/db";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export async function togglePlatformAdmin(userId: string, makeAdmin: boolean): Promise<void> {
  const admin = await requirePlatformAdmin();
  if (!makeAdmin && admin.userId === userId) throw new Error("CANNOT_DEMOTE_SELF");
  await getDb().update(schema.users).set({ isPlatformAdmin: makeAdmin }).where(eq(schema.users.id, userId));
  revalidatePath("/admin/users");
}
```

- [ ] **Step 2: Create the users page**

```tsx
// apps/web/src/app/(with-layout)/admin/users/page.tsx
import { count, eq } from "drizzle-orm";
import { getDb, schema } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { togglePlatformAdmin } from "./actions";

export default async function AdminUsersPage() {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      name: schema.users.name,
      isPlatformAdmin: schema.users.isPlatformAdmin,
      createdAt: schema.users.createdAt,
      memberCount: count(schema.memberships.id),
    })
    .from(schema.users)
    .leftJoin(schema.memberships, eq(schema.memberships.userId, schema.users.id))
    .groupBy(schema.users.id);

  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Kullanıcılar" parent="Yönetim" parentHref="/admin" />
        <div className="card">
          <div className="card-body">
            <table className="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>E-posta</th><th>Ad</th><th>Tenant</th><th>Platform Admin</th><th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td>{u.email}</td>
                    <td>{u.name ?? "—"}</td>
                    <td>{u.memberCount}</td>
                    <td>
                      {u.isPlatformAdmin
                        ? <span className="badge bg-success">Evet</span>
                        : <span className="badge bg-secondary">Hayır</span>}
                    </td>
                    <td className="text-end">
                      <form action={async () => { "use server"; await togglePlatformAdmin(u.id, !u.isPlatformAdmin); }}>
                        <button className="btn btn-sm btn-outline-primary" type="submit">
                          {u.isPlatformAdmin ? "Admin'i kaldır" : "Admin yap"}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add "apps/web/src/app/(with-layout)/admin/users"
git commit -m "feat(web): user management (list + toggle platform admin)"
```

---

## Task 7: System settings page (`/admin/settings`)

**Files:** `apps/web/src/app/(with-layout)/admin/settings/actions.ts`, `apps/web/src/app/(with-layout)/admin/settings/page.tsx`

- [ ] **Step 1: Create the save action**

```ts
// apps/web/src/app/(with-layout)/admin/settings/actions.ts
"use server";
import { updatePlatformSettings } from "@velocity/db";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export async function saveSettings(formData: FormData): Promise<void> {
  await requirePlatformAdmin();
  const str = (k: string) => String(formData.get(k) ?? "");
  await updatePlatformSettings({
    siteName: str("siteName") || "Velocity",
    logoUrl: str("logoUrl") || null,
    contactEmail: str("contactEmail") || null,
    registrationOpen: formData.get("registrationOpen") === "on",
    requireEmailVerification: formData.get("requireEmailVerification") === "on",
    defaultLocale: str("defaultLocale") || "tr",
    defaultCurrency: str("defaultCurrency") || "TRY",
    exchangeRateSource: str("exchangeRateSource") || "tcmb",
    smtpHost: str("smtpHost") || null,
    smtpPort: str("smtpPort") ? Number(str("smtpPort")) : null,
    smtpUser: str("smtpUser") || null,
    smtpFrom: str("smtpFrom") || null,
    anthropicApiKey: str("anthropicApiKey"),
    smtpPass: str("smtpPass"),
  });
  revalidatePath("/admin/settings");
}
```

- [ ] **Step 2: Create the settings page**

```tsx
// apps/web/src/app/(with-layout)/admin/settings/page.tsx
import { getPlatformSettings } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { saveSettings } from "./actions";

export default async function AdminSettingsPage() {
  const s = await getPlatformSettings();
  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Genel Ayarlar" parent="Yönetim" parentHref="/admin" />
        <form action={saveSettings}>
          <div className="card">
            <div className="card-header"><h5 className="mb-0">Site Kimliği</h5></div>
            <div className="card-body row g-3">
              <div className="col-md-4">
                <label className="form-label">Site Adı</label>
                <input className="form-control" name="siteName" defaultValue={s.siteName} />
              </div>
              <div className="col-md-4">
                <label className="form-label">Logo URL</label>
                <input className="form-control" name="logoUrl" defaultValue={s.logoUrl ?? ""} />
              </div>
              <div className="col-md-4">
                <label className="form-label">İletişim E-postası</label>
                <input className="form-control" name="contactEmail" defaultValue={s.contactEmail ?? ""} />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h5 className="mb-0">Kayıt</h5></div>
            <div className="card-body">
              <div className="form-check form-switch mb-2">
                <input className="form-check-input" type="checkbox" id="registrationOpen" name="registrationOpen" defaultChecked={s.registrationOpen} />
                <label className="form-check-label" htmlFor="registrationOpen">Self-serve kayıt açık</label>
              </div>
              <div className="form-check form-switch">
                <input className="form-check-input" type="checkbox" id="requireEmailVerification" name="requireEmailVerification" defaultChecked={s.requireEmailVerification} />
                <label className="form-check-label" htmlFor="requireEmailVerification">E-posta doğrulaması zorunlu</label>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h5 className="mb-0">Varsayılanlar</h5></div>
            <div className="card-body row g-3">
              <div className="col-md-4">
                <label className="form-label">Dil</label>
                <input className="form-control" name="defaultLocale" defaultValue={s.defaultLocale} />
              </div>
              <div className="col-md-4">
                <label className="form-label">Para Birimi</label>
                <input className="form-control" name="defaultCurrency" defaultValue={s.defaultCurrency} />
              </div>
              <div className="col-md-4">
                <label className="form-label">Kur Kaynağı</label>
                <select className="form-select" name="exchangeRateSource" defaultValue={s.exchangeRateSource}>
                  <option value="tcmb">TCMB</option>
                  <option value="manuel">Manuel</option>
                </select>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h5 className="mb-0">AI &amp; SMTP</h5></div>
            <div className="card-body row g-3">
              <div className="col-md-6">
                <label className="form-label">Anthropic API Anahtarı {s.anthropicKeySet ? <span className="badge bg-success ms-1">kayıtlı</span> : <span className="badge bg-secondary ms-1">boş</span>}</label>
                <input className="form-control" name="anthropicApiKey" type="password" placeholder={s.anthropicKeySet ? "Değiştirmek için yeni anahtar girin" : "sk-..."} />
              </div>
              <div className="col-md-6">
                <label className="form-label">SMTP Şifresi {s.smtpPassSet ? <span className="badge bg-success ms-1">kayıtlı</span> : <span className="badge bg-secondary ms-1">boş</span>}</label>
                <input className="form-control" name="smtpPass" type="password" placeholder={s.smtpPassSet ? "Değiştirmek için yeni şifre girin" : ""} />
              </div>
              <div className="col-md-3"><label className="form-label">SMTP Host</label><input className="form-control" name="smtpHost" defaultValue={s.smtpHost ?? ""} /></div>
              <div className="col-md-3"><label className="form-label">SMTP Port</label><input className="form-control" name="smtpPort" type="number" defaultValue={s.smtpPort ?? ""} /></div>
              <div className="col-md-3"><label className="form-label">SMTP Kullanıcı</label><input className="form-control" name="smtpUser" defaultValue={s.smtpUser ?? ""} /></div>
              <div className="col-md-3"><label className="form-label">Gönderen (From)</label><input className="form-control" name="smtpFrom" defaultValue={s.smtpFrom ?? ""} /></div>
            </div>
          </div>

          <div className="text-end mb-4">
            <button className="btn btn-primary" type="submit">Kaydet</button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — `/admin/settings` present.

- [ ] **Step 4: Commit**

```bash
git add "apps/web/src/app/(with-layout)/admin/settings"
git commit -m "feat(web): system settings form (site, registration, defaults, AI/SMTP)"
```

---

## Task 8: Registration toggle + admin menu/button

**Files:** `apps/web/src/app/(auth)/register/actions.ts`, `apps/web/src/app/(auth)/register/page.tsx`, `apps/web/src/layouts/Layouts/LayoutMenuData.tsx`, `apps/web/src/components/layout/AdminToggleButton.tsx`

- [ ] **Step 1: Enforce `registration_open` in the register action**

In `apps/web/src/app/(auth)/register/actions.ts`, add the settings import and check at the top of `registerAction` (before validation):

```ts
import { getDb, registerTenantOwner } from "@velocity/auth"; // existing imports stay
```
(keep existing imports) and add:
```ts
import { getPlatformSettings } from "@velocity/db";
```
At the start of `registerAction`, after reading fields:
```ts
  const settings = await getPlatformSettings();
  if (!settings.registrationOpen) return { ok: false, error: "Kayıt şu anda kapalı." };
```

- [ ] **Step 2: Show a closed notice on `/register`**

Replace `apps/web/src/app/(auth)/register/page.tsx`:

```tsx
import { getPlatformSettings } from "@velocity/db";
import Register from "@/components/auth/Register";

export default async function RegisterPage() {
  const { registrationOpen } = await getPlatformSettings();
  if (!registrationOpen) {
    return (
      <div className="d-flex min-vh-100 align-items-center justify-content-center p-4">
        <div className="text-center">
          <h4>Kayıt şu anda kapalı</h4>
          <p className="text-muted">Daha sonra tekrar deneyin.</p>
          <a href="/login" className="btn btn-primary">Girişe dön</a>
        </div>
      </div>
    );
  }
  return <Register />;
}
```

- [ ] **Step 3: Add Dashboard to the admin menu**

In `apps/web/src/layouts/Layouts/LayoutMenuData.tsx`, change the `adminMenu` array to start with a dashboard item:

```tsx
  const adminMenu: any = [
    { label: "Yönetim", isHeader: true },
    { id: "admin-dashboard", label: "Yönetim Paneli", icon: "ri-dashboard-line", link: "/admin" },
    { id: "admin-tenants", label: "Tenant'lar", icon: "ri-building-2-line", link: "/admin/tenants" },
    { id: "admin-users", label: "Kullanıcılar", icon: "ri-team-line", link: "/admin/users" },
    { id: "admin-settings", label: "Genel Ayarlar", icon: "ri-settings-3-line", link: "/admin/settings" },
  ];
```

- [ ] **Step 4: Point the Yönetim button at `/admin`**

In `apps/web/src/components/layout/AdminToggleButton.tsx`, change the non-admin href:

```tsx
  const href = inAdmin ? "/dashboard" : "/admin";
```

- [ ] **Step 5: Build + full test suite**

Run: `pnpm --filter @velocity/web build && pnpm test`
Expected: web builds; `@velocity/db` (crypto+settings added) and `@velocity/auth` tests green.

- [ ] **Step 6: Manual smoke**

`pnpm --filter @velocity/web dev`; as `boss@acme.com`: click **Yönetim** → `/admin` dashboard with counts; **Kullanıcılar** lists users and toggling admin works; **Genel Ayarlar** saves (set Anthropic key → shows "kayıtlı"; turning off registration → `/register` shows the closed notice).

- [ ] **Step 7: Commit**

```bash
git add "apps/web/src/app/(auth)/register" apps/web/src/layouts/Layouts/LayoutMenuData.tsx apps/web/src/components/layout/AdminToggleButton.tsx
git commit -m "feat(web): enforce registration toggle; admin dashboard menu + button"
```

---

## Done criteria

- `/admin` shows live counts; `/admin/users` lists users and toggles platform-admin (no self-demote); `/admin/settings` saves all four sections with secrets encrypted at rest and never echoed.
- Turning off registration blocks `/register`.
- Every admin server action is guarded by `requirePlatformAdmin`.
- `@velocity/db` crypto + settings unit tests pass; full repo test suite green.
