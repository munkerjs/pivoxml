# Velzon Slice 2 — Public Site + Registration + Admin Mode

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the public marketing site, a working self-serve registration (new tenant + owner with KVKK consent), remove the auto-opening theme customizer, and add a platform-admin mode that swaps the topbar button + sidebar menu.

**Architecture:** New `consents` table + `phone` column in `@velocity/db`. A `registerTenantOwner` transaction in `@velocity/auth` (unit-tested). Public pages live in an `app/(public)` route group with their own nav/footer; registration uses the Velzon cover layout wired to a server action. Admin pages live under `app/(with-layout)/admin/*` (reusing the Velzon shell); the sidebar menu and a topbar button switch based on `pathname` and `session.user.isPlatformAdmin`.

**Tech Stack:** Next 16 (App Router), Bootstrap 5 + reactstrap, Auth.js v5, Drizzle + Postgres RLS, `@node-rs/argon2`, Vitest + Testcontainers.

**Builds on:** `docs/superpowers/specs/2026-06-26-velzon-frontend-integration-design.md` (§4 + §4.5).

**Pre-req:** Docker infra up; DB migrated + seeded.

---

## File map

| File | Responsibility |
|------|----------------|
| `packages/db/src/schema/foundation.ts` | + `phone` on users, + `consents` table/enum |
| `packages/db/migrations/*` | generated migration for the above |
| `packages/db/migrations/rls/0000_rls.sql` | add `consents` to RLS array |
| `packages/auth/src/register.ts` | `registerTenantOwner` transaction + `slugify` |
| `packages/auth/src/index.ts` | export register |
| `packages/auth/test/register.test.ts` | registration unit tests |
| `apps/web/src/app/(public)/layout.tsx` | public nav + footer shell |
| `apps/web/src/app/(public)/page.tsx` | Anasayfa |
| `apps/web/src/app/(public)/hakkimizda/page.tsx` | About |
| `apps/web/src/app/(public)/fiyatlandirma/page.tsx` | Pricing (informational) |
| `apps/web/src/app/(public)/iletisim/page.tsx` | Contact |
| `apps/web/src/app/(public)/{kvkk,gizlilik,ticari-ileti,uyelik-sozlesmesi}/page.tsx` | legal (template) |
| `apps/web/src/app/page.tsx` | DELETED (home moves to (public)) |
| `apps/web/src/components/auth/Register.tsx` | cover signup form |
| `apps/web/src/app/(auth)/register/page.tsx` | renders `<Register/>` |
| `apps/web/src/app/(auth)/register/actions.ts` | server action calling registerTenantOwner + signIn |
| `apps/web/src/app/(auth)/forgot-password/page.tsx` | stub reset request |
| `apps/web/src/middleware.ts` | public paths + `/admin` gating |
| `apps/web/src/layouts/Layouts/index.tsx` | remove `<RightSidebar/>` |
| `apps/web/src/layouts/Layouts/LayoutMenuData.tsx` | app vs admin menu by pathname |
| `apps/web/src/components/layout/AdminToggleButton.tsx` | Yönetim / Panele Geri Dön |
| `apps/web/src/layouts/Layouts/Header.tsx` | render AdminToggleButton |
| `apps/web/src/app/(with-layout)/admin/{tenants,users,settings}/page.tsx` | admin placeholders |

---

## Task 1: Schema — `phone` + `consents`

**Files:** `packages/db/src/schema/foundation.ts`, `packages/db/migrations/rls/0000_rls.sql`

- [ ] **Step 1: Add `phone` to the `users` table**

In `foundation.ts`, inside the `users` pgTable column block, add after `name`:

```ts
  phone: text("phone"),
```

- [ ] **Step 2: Add the consents enum + table**

Append to `foundation.ts`:

```ts
export const consentDocType = pgEnum("consent_doc_type", [
  "kvkk",
  "privacy",
  "commercial_message",
  "membership_agreement",
]);

export const consents = pgTable("consents", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  documentType: consentDocType("document_type").notNull(),
  documentVersion: text("document_version").notNull(),
  accepted: boolean("accepted").notNull().default(false),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("consents_tenant_idx").on(t.tenantId),
  byUser: index("consents_user_idx").on(t.userId),
}));
```

- [ ] **Step 3: Add `consents` to the RLS migration array**

In `packages/db/migrations/rls/0000_rls.sql`, change the FOREACH array to include consents:

```sql
  FOREACH t IN ARRAY ARRAY['memberships','invitations','audit_logs','job_runs','consents']
```

- [ ] **Step 4: Generate the migration**

Run: `pnpm --filter @velocity/db generate`
Expected: a new `migrations/0001_*.sql` adding `phone` + `consents` (+ enum).

- [ ] **Step 5: Apply migrations to local DB**

Run: `docker compose up -d postgres && DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db migrate`
Expected: `migrations applied`.

- [ ] **Step 6: Verify consents has RLS**

Run: `docker exec velocity-postgres-1 psql -U velocity -d velocity -c "select tablename, rowsecurity from pg_tables where tablename='consents';"`
Expected: `consents | t`.

- [ ] **Step 7: Commit**

```bash
git add packages/db/src/schema/foundation.ts packages/db/migrations
git commit -m "feat(db): add users.phone and consents table (+RLS)"
```

---

## Task 2: `registerTenantOwner` (TDD)

**Files:** `packages/auth/src/register.ts`, `packages/auth/src/index.ts`, `packages/auth/test/register.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// packages/auth/test/register.test.ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "../../db/test/helpers/pgContainer";
import { schema } from "@velocity/db";
import { registerTenantOwner } from "../src/register";

let h: TestDb;
beforeAll(async () => { h = await startTestDb(); }, 120_000);
afterAll(async () => { await h.stop(); });

const base = {
  fullName: "Ali Veli",
  phone: "+90 555 000 0000",
  password: "pw123456",
  consents: { kvkk: true, membershipAgreement: true, commercialMessage: false },
  ip: "127.0.0.1",
};

test("creates user + tenant + owner membership + consent rows", async () => {
  const principal = await registerTenantOwner(h.db, { ...base, email: "ali@x.com" });
  expect(principal.email).toBe("ali@x.com");
  expect(principal.memberships).toHaveLength(1);
  expect(principal.memberships[0].role).toBe("owner");

  const user = await h.db.query.users.findFirst({ where: eq(schema.users.email, "ali@x.com") });
  expect(user?.phone).toBe("+90 555 000 0000");

  const rows = await h.db.select().from(schema.consents).where(eq(schema.consents.userId, user!.id));
  expect(rows).toHaveLength(3);
  const commercial = rows.find((r) => r.documentType === "commercial_message");
  expect(commercial?.accepted).toBe(false);
  const kvkk = rows.find((r) => r.documentType === "kvkk");
  expect(kvkk?.accepted).toBe(true);
});

test("rejects when a required consent is missing", async () => {
  await expect(
    registerTenantOwner(h.db, { ...base, email: "b@x.com", consents: { kvkk: false, membershipAgreement: true, commercialMessage: false } }),
  ).rejects.toThrow("REQUIRED_CONSENT_MISSING");
});

test("rejects a duplicate email", async () => {
  await registerTenantOwner(h.db, { ...base, email: "dupe@x.com" });
  await expect(
    registerTenantOwner(h.db, { ...base, email: "dupe@x.com" }),
  ).rejects.toThrow("EMAIL_TAKEN");
});

test("generates unique slugs for identical names", async () => {
  const p1 = await registerTenantOwner(h.db, { ...base, email: "s1@x.com", fullName: "Same Name" });
  const p2 = await registerTenantOwner(h.db, { ...base, email: "s2@x.com", fullName: "Same Name" });
  expect(p1.memberships[0].tenantSlug).not.toBe(p2.memberships[0].tenantSlug);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @velocity/auth test register`
Expected: FAIL — cannot find module `../src/register`.

- [ ] **Step 3: Implement `packages/auth/src/register.ts`**

```ts
import { eq } from "drizzle-orm";
import { schema, type Database } from "@velocity/db";
import { hashPassword } from "./password";
import type { Principal } from "./types";

const DOC_VERSION = "1.0";

export interface RegisterInput {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  consents: { kvkk: boolean; membershipAgreement: boolean; commercialMessage: boolean };
  ip?: string;
}

/** Lowercase ASCII slug; Turkish letters folded; non-alphanumerics to hyphens. */
export function slugify(input: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
  return input
    .toLowerCase()
    .replace(/[çğıöşü]/g, (c) => map[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "tenant";
}

/** Create a new tenant + owner user + consent records in one transaction.
 * Uses the admin (superuser) db handle, which bypasses RLS, for the initial writes. */
export async function registerTenantOwner(db: Database, input: RegisterInput): Promise<Principal> {
  if (!input.consents.kvkk || !input.consents.membershipAgreement) {
    throw new Error("REQUIRED_CONSENT_MISSING");
  }

  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, input.email) });
  if (existing) throw new Error("EMAIL_TAKEN");

  // Unique slug.
  const baseSlug = slugify(input.fullName);
  let slug = baseSlug;
  for (let i = 0; i < 5; i++) {
    const clash = await db.query.tenants.findFirst({ where: eq(schema.tenants.slug, slug) });
    if (!clash) break;
    slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const passwordHash = await hashPassword(input.password);

  return db.transaction(async (tx) => {
    const [tenant] = await tx.insert(schema.tenants).values({ name: input.fullName, slug }).returning();
    const [user] = await tx.insert(schema.users).values({
      email: input.email, name: input.fullName, phone: input.phone ?? null, passwordHash,
    }).returning();
    await tx.insert(schema.memberships).values({ tenantId: tenant.id, userId: user.id, role: "owner" });
    await tx.insert(schema.consents).values([
      { tenantId: tenant.id, userId: user.id, documentType: "kvkk", documentVersion: DOC_VERSION, accepted: true, ip: input.ip ?? null },
      { tenantId: tenant.id, userId: user.id, documentType: "membership_agreement", documentVersion: DOC_VERSION, accepted: true, ip: input.ip ?? null },
      { tenantId: tenant.id, userId: user.id, documentType: "commercial_message", documentVersion: DOC_VERSION, accepted: input.consents.commercialMessage, ip: input.ip ?? null },
    ]);
    return {
      userId: user.id, email: user.email, isPlatformAdmin: user.isPlatformAdmin,
      memberships: [{ tenantId: tenant.id, tenantSlug: slug, role: "owner" }],
    };
  });
}
```

- [ ] **Step 4: Export it**

Add to `packages/auth/src/index.ts`:

```ts
export { registerTenantOwner, slugify } from "./register";
export type { RegisterInput } from "./register";
```

- [ ] **Step 5: Run the tests + type-check**

Run: `pnpm --filter @velocity/auth test register && pnpm --filter @velocity/auth build`
Expected: PASS (4 tests) + clean type-check.

- [ ] **Step 6: Commit**

```bash
git add packages/auth/src/register.ts packages/auth/src/index.ts packages/auth/test/register.test.ts
git commit -m "feat(auth): registerTenantOwner transaction (tenant+owner+consents)"
```

---

## Task 3: Register page (cover) + server action

**Files:** `apps/web/src/app/(auth)/register/actions.ts`, `apps/web/src/components/auth/Register.tsx`, `apps/web/src/app/(auth)/register/page.tsx`

- [ ] **Step 1: Create the server action**

```ts
// apps/web/src/app/(auth)/register/actions.ts
"use server";
import { headers } from "next/headers";
import { getDb } from "@velocity/db";
import { registerTenantOwner } from "@velocity/auth";

export interface RegisterResult { ok: boolean; error?: string }

export async function registerAction(formData: FormData): Promise<RegisterResult> {
  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  const kvkk = formData.get("kvkk") === "on";
  const membershipAgreement = formData.get("membershipAgreement") === "on";
  const commercialMessage = formData.get("commercialMessage") === "on";

  if (!fullName || !email || !password) return { ok: false, error: "Zorunlu alanları doldurun." };
  if (password.length < 6) return { ok: false, error: "Şifre en az 6 karakter olmalı." };
  if (password !== passwordConfirm) return { ok: false, error: "Şifreler eşleşmiyor." };
  if (!kvkk || !membershipAgreement) return { ok: false, error: "KVKK ve Üyelik Sözleşmesi onayı zorunludur." };

  const ip = (await headers()).get("x-forwarded-for") ?? undefined;
  try {
    await registerTenantOwner(getDb(), {
      fullName, email, phone: phone || undefined, password,
      consents: { kvkk, membershipAgreement, commercialMessage }, ip,
    });
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === "EMAIL_TAKEN") return { ok: false, error: "Bu e-posta zaten kayıtlı." };
    return { ok: false, error: "Kayıt sırasında bir hata oluştu." };
  }
}
```

- [ ] **Step 2: Create the Register component (cover layout)**

```tsx
// apps/web/src/components/auth/Register.tsx
"use client";
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Card, Col, Container, Input, Label, Row, Button, Form, Alert, Spinner } from "reactstrap";
import AuthSlider from "@/components/auth/AuthSlider";
import { registerAction } from "@/app/(auth)/register/actions";

const Register = () => {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const fd = new FormData(e.currentTarget);
    const res = await registerAction(fd);
    if (!res.ok) { setLoading(false); setError(res.error ?? "Hata"); return; }
    const signRes = await signIn("credentials", {
      email: String(fd.get("email")), password: String(fd.get("password")), redirect: false,
    });
    setLoading(false);
    if (signRes?.error) { router.push("/login"); return; }
    router.push("/dashboard");
  };

  return (
    <div className="auth-page-wrapper auth-bg-cover py-5 d-flex justify-content-center align-items-center min-vh-100">
      <div className="bg-overlay"></div>
      <div className="auth-page-content overflow-hidden pt-lg-5">
        <Container>
          <Row>
            <Col lg={12}>
              <Card className="overflow-hidden card-bg-fill galaxy-border-none">
                <Row className="g-0">
                  <AuthSlider />
                  <Col lg={6}>
                    <div className="p-lg-5 p-4">
                      <h5 className="text-primary">Hesap oluştur</h5>
                      <p className="text-muted">Velocity&apos;ye ücretsiz kaydolun.</p>
                      <div className="mt-4">
                        {error && <Alert color="danger">{error}</Alert>}
                        <Form onSubmit={onSubmit}>
                          <div className="mb-3">
                            <Label htmlFor="fullName" className="form-label">Ad Soyad</Label>
                            <Input id="fullName" name="fullName" type="text" required />
                          </div>
                          <div className="mb-3">
                            <Label htmlFor="email" className="form-label">E-posta</Label>
                            <Input id="email" name="email" type="email" required />
                          </div>
                          <div className="mb-3">
                            <Label htmlFor="phone" className="form-label">Telefon</Label>
                            <Input id="phone" name="phone" type="tel" />
                          </div>
                          <div className="mb-3">
                            <Label htmlFor="password" className="form-label">Şifre</Label>
                            <Input id="password" name="password" type="password" required />
                          </div>
                          <div className="mb-3">
                            <Label htmlFor="passwordConfirm" className="form-label">Şifre Tekrar</Label>
                            <Input id="passwordConfirm" name="passwordConfirm" type="password" required />
                          </div>
                          <div className="form-check mb-2">
                            <Input className="form-check-input" type="checkbox" id="kvkk" name="kvkk" />
                            <Label className="form-check-label" htmlFor="kvkk">
                              <Link href="/kvkk" target="_blank">KVKK Aydınlatma Metni</Link>&apos;ni okudum, onaylıyorum.
                            </Label>
                          </div>
                          <div className="form-check mb-2">
                            <Input className="form-check-input" type="checkbox" id="membershipAgreement" name="membershipAgreement" />
                            <Label className="form-check-label" htmlFor="membershipAgreement">
                              <Link href="/uyelik-sozlesmesi" target="_blank">Üyelik Sözleşmesi</Link>&apos;ni kabul ediyorum.
                            </Label>
                          </div>
                          <div className="form-check mb-3">
                            <Input className="form-check-input" type="checkbox" id="commercialMessage" name="commercialMessage" />
                            <Label className="form-check-label" htmlFor="commercialMessage">
                              <Link href="/ticari-ileti" target="_blank">Ticari İleti</Link> almak istiyorum (opsiyonel).
                            </Label>
                          </div>
                          <Button color="success" className="w-100" type="submit" disabled={loading}>
                            {loading ? <Spinner size="sm" className="me-2" /> : null}
                            Kayıt ol
                          </Button>
                        </Form>
                      </div>
                      <div className="mt-4 text-center">
                        <p className="mb-0">
                          Zaten hesabın var mı?{" "}
                          <Link href="/login" className="fw-semibold text-primary text-decoration-underline">Giriş yap</Link>
                        </p>
                      </div>
                    </div>
                  </Col>
                </Row>
              </Card>
            </Col>
          </Row>
        </Container>
      </div>
    </div>
  );
};

export default Register;
```

- [ ] **Step 3: Create the register page**

```tsx
// apps/web/src/app/(auth)/register/page.tsx
import Register from "@/components/auth/Register";

export default function RegisterPage() {
  return <Register />;
}
```

- [ ] **Step 4: Build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — route `/register` present.

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/(auth)/register" apps/web/src/components/auth/Register.tsx
git commit -m "feat(web): working cover registration (tenant+owner+consent) + auto sign-in"
```

---

## Task 4: Public layout + marketing pages

**Files:** `apps/web/src/app/(public)/layout.tsx`, `(public)/page.tsx`, `(public)/hakkimizda/page.tsx`, `(public)/fiyatlandirma/page.tsx`, `(public)/iletisim/page.tsx`; delete `apps/web/src/app/page.tsx`.

- [ ] **Step 1: Delete the old root redirect page (home moves into (public))**

```bash
rm -f "apps/web/src/app/page.tsx"
```

- [ ] **Step 2: Create the public layout (nav + footer)**

```tsx
// apps/web/src/app/(public)/layout.tsx
import type { ReactNode } from "react";
import Link from "next/link";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="d-flex flex-column min-vh-100">
      <nav className="navbar navbar-expand-lg bg-white border-bottom">
        <div className="container">
          <Link href="/" className="navbar-brand fw-bold fs-4">Velocity</Link>
          <div className="d-flex gap-3 align-items-center">
            <Link href="/hakkimizda" className="nav-link d-inline">Hakkımızda</Link>
            <Link href="/fiyatlandirma" className="nav-link d-inline">Fiyatlandırma</Link>
            <Link href="/iletisim" className="nav-link d-inline">İletişim</Link>
            <Link href="/login" className="btn btn-outline-primary btn-sm">Giriş</Link>
            <Link href="/register" className="btn btn-primary btn-sm">Kayıt Ol</Link>
          </div>
        </div>
      </nav>
      <main className="flex-grow-1">{children}</main>
      <footer className="bg-light border-top py-4 mt-5">
        <div className="container d-flex flex-wrap justify-content-between gap-2 small text-muted">
          <span>© {new Date().getFullYear()} Velocity</span>
          <span className="d-flex gap-3">
            <Link href="/kvkk">KVKK</Link>
            <Link href="/gizlilik">Gizlilik</Link>
            <Link href="/uyelik-sozlesmesi">Üyelik Sözleşmesi</Link>
            <Link href="/ticari-ileti">Ticari İleti</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
```

- [ ] **Step 3: Create the home page**

```tsx
// apps/web/src/app/(public)/page.tsx
import Link from "next/link";

export default function HomePage() {
  return (
    <section className="container py-5 text-center">
      <h1 className="display-5 fw-bold mb-3">Çok tedarikçili e-ticaret orkestrasyonu</h1>
      <p className="lead text-muted mb-4">
        Yüzlerce tedarikçiden gelen ürünleri tek panelde birleştirin; fiyat ve stoğu anlık
        senkronize edip WooCommerce, Shopify ve daha fazlasına yayın yapın.
      </p>
      <div className="d-flex gap-2 justify-content-center">
        <Link href="/register" className="btn btn-primary btn-lg">Ücretsiz başla</Link>
        <Link href="/fiyatlandirma" className="btn btn-outline-secondary btn-lg">Fiyatları gör</Link>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Create About**

```tsx
// apps/web/src/app/(public)/hakkimizda/page.tsx
export default function AboutPage() {
  return (
    <section className="container py-5" style={{ maxWidth: 800 }}>
      <h1 className="fw-bold mb-3">Hakkımızda</h1>
      <p className="text-muted">
        Velocity, çok tedarikçili e-ticaret operasyonlarını tek bir akıllı motorda birleştirir:
        XML import, akıllı ürün eşleştirme, dinamik fiyatlama ve çok kanallı senkronizasyon.
      </p>
      <p className="text-muted">Bu metin placeholder&apos;dır; nihai içerik sonra eklenecek.</p>
    </section>
  );
}
```

- [ ] **Step 5: Create Pricing (informational)**

```tsx
// apps/web/src/app/(public)/fiyatlandirma/page.tsx
import Link from "next/link";

const plans = [
  { name: "Başlangıç", price: "₺0", features: ["1 tedarikçi", "Tek kanal", "Manuel import"] },
  { name: "Profesyonel", price: "₺—", features: ["Sınırsız tedarikçi", "Çok kanal", "Otomatik import + kural motoru"] },
  { name: "Kurumsal", price: "İletişime geçin", features: ["AI eşleştirme", "Öncelikli destek", "Özel entegrasyon"] },
];

export default function PricingPage() {
  return (
    <section className="container py-5">
      <h1 className="fw-bold text-center mb-4">Fiyatlandırma</h1>
      <div className="row g-4 justify-content-center">
        {plans.map((p) => (
          <div className="col-md-4" key={p.name}>
            <div className="card h-100 text-center">
              <div className="card-body">
                <h5 className="card-title">{p.name}</h5>
                <div className="display-6 fw-bold my-3">{p.price}</div>
                <ul className="list-unstyled text-muted">
                  {p.features.map((f) => <li key={f} className="mb-1">{f}</li>)}
                </ul>
                <Link href="/register" className="btn btn-primary mt-2">Başla</Link>
              </div>
            </div>
          </div>
        ))}
      </div>
      <p className="text-center text-muted small mt-4">Ödeme entegrasyonu yakında; şimdilik kayıt ücretsizdir.</p>
    </section>
  );
}
```

- [ ] **Step 6: Create Contact (stub)**

```tsx
// apps/web/src/app/(public)/iletisim/page.tsx
export default function ContactPage() {
  return (
    <section className="container py-5" style={{ maxWidth: 640 }}>
      <h1 className="fw-bold mb-3">İletişim</h1>
      <p className="text-muted">Sorularınız için: <a href="mailto:info@velocity.app">info@velocity.app</a></p>
      <form className="mt-4" action="#">
        <div className="mb-3"><label className="form-label">Ad Soyad</label><input className="form-control" name="name" /></div>
        <div className="mb-3"><label className="form-label">E-posta</label><input className="form-control" type="email" name="email" /></div>
        <div className="mb-3"><label className="form-label">Mesaj</label><textarea className="form-control" name="message" rows={4} /></div>
        <button className="btn btn-primary" type="submit">Gönder</button>
        <p className="text-muted small mt-2">Form gönderimi yakında aktifleşecek.</p>
      </form>
    </section>
  );
}
```

- [ ] **Step 7: Build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — routes `/`, `/hakkimizda`, `/fiyatlandirma`, `/iletisim`. (They will redirect to /login until Task 6 marks them public — that's fine; build only checks compilation.)

- [ ] **Step 8: Commit**

```bash
git add "apps/web/src/app/(public)"
git commit -m "feat(web): public marketing site (home, about, pricing, contact)"
```

---

## Task 5: Legal pages (templates)

**Files:** `apps/web/src/app/(public)/{kvkk,gizlilik,ticari-ileti,uyelik-sozlesmesi}/page.tsx`

- [ ] **Step 1: Create the four legal pages**

Each is the same shape with different title/body. Create all four:

```tsx
// apps/web/src/app/(public)/kvkk/page.tsx
export default function KvkkPage() {
  return (
    <section className="container py-5" style={{ maxWidth: 800 }}>
      <h1 className="fw-bold mb-3">KVKK Aydınlatma Metni</h1>
      <p className="text-muted">Bu metin bir şablondur (sürüm 1.0). Nihai, hukuki olarak bağlayıcı KVKK aydınlatma metni buraya eklenecektir.</p>
    </section>
  );
}
```

```tsx
// apps/web/src/app/(public)/gizlilik/page.tsx
export default function PrivacyPage() {
  return (
    <section className="container py-5" style={{ maxWidth: 800 }}>
      <h1 className="fw-bold mb-3">Gizlilik Politikası</h1>
      <p className="text-muted">Bu metin bir şablondur (sürüm 1.0). Nihai gizlilik politikası buraya eklenecektir.</p>
    </section>
  );
}
```

```tsx
// apps/web/src/app/(public)/ticari-ileti/page.tsx
export default function CommercialMessagePage() {
  return (
    <section className="container py-5" style={{ maxWidth: 800 }}>
      <h1 className="fw-bold mb-3">Ticari İleti Onayı</h1>
      <p className="text-muted">Bu metin bir şablondur (sürüm 1.0). Nihai ticari ileti / izin metni buraya eklenecektir.</p>
    </section>
  );
}
```

```tsx
// apps/web/src/app/(public)/uyelik-sozlesmesi/page.tsx
export default function MembershipAgreementPage() {
  return (
    <section className="container py-5" style={{ maxWidth: 800 }}>
      <h1 className="fw-bold mb-3">Üyelik Sözleşmesi</h1>
      <p className="text-muted">Bu metin bir şablondur (sürüm 1.0). Nihai üyelik sözleşmesi buraya eklenecektir.</p>
    </section>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add "apps/web/src/app/(public)/kvkk" "apps/web/src/app/(public)/gizlilik" "apps/web/src/app/(public)/ticari-ileti" "apps/web/src/app/(public)/uyelik-sozlesmesi"
git commit -m "feat(web): legal pages (template content, v1.0)"
```

---

## Task 6: Middleware public paths + forgot-password stub

**Files:** `apps/web/src/middleware.ts`, `apps/web/src/app/(auth)/forgot-password/page.tsx`

- [ ] **Step 1: Update middleware public paths + admin gating**

Replace `apps/web/src/middleware.ts` with:

```ts
import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import type { MembershipInfo } from "@velocity/auth";

const { auth } = NextAuth(authConfig);

const PUBLIC_EXACT = ["/"];
const PUBLIC_PREFIXES = [
  "/hakkimizda", "/fiyatlandirma", "/iletisim",
  "/kvkk", "/gizlilik", "/ticari-ileti", "/uyelik-sozlesmesi",
  "/login", "/register", "/forgot-password", "/api/auth",
];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isPublic = PUBLIC_EXACT.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
  if (isPublic) return NextResponse.next();

  if (!req.auth) return NextResponse.redirect(new URL("/login", req.nextUrl));
  const user = req.auth.user as { memberships?: MembershipInfo[]; isPlatformAdmin?: boolean };
  if ((user.memberships ?? []).length === 0) return NextResponse.redirect(new URL("/login", req.nextUrl));

  // Admin area is gated to platform admins.
  if (pathname.startsWith("/admin") && !user.isPlatformAdmin) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl));
  }
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|assets|.*\\..*).*)"],
};
```

- [ ] **Step 2: Create the forgot-password stub page**

```tsx
// apps/web/src/app/(auth)/forgot-password/page.tsx
"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Card, Col, Container, Input, Label, Row, Button, Form, Alert } from "reactstrap";
import AuthSlider from "@/components/auth/AuthSlider";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  return (
    <div className="auth-page-wrapper auth-bg-cover py-5 d-flex justify-content-center align-items-center min-vh-100">
      <div className="bg-overlay"></div>
      <div className="auth-page-content overflow-hidden pt-lg-5">
        <Container>
          <Row>
            <Col lg={12}>
              <Card className="overflow-hidden card-bg-fill galaxy-border-none">
                <Row className="g-0">
                  <AuthSlider />
                  <Col lg={6}>
                    <div className="p-lg-5 p-4">
                      <h5 className="text-primary">Şifremi unuttum</h5>
                      <p className="text-muted">E-postanı gir, sıfırlama bağlantısı gönderelim.</p>
                      {sent ? (
                        <Alert color="success">Eğer bu e-posta kayıtlıysa, sıfırlama bağlantısı gönderildi. (E-posta gönderimi yakında aktifleşecek.)</Alert>
                      ) : (
                        <Form onSubmit={(e) => { e.preventDefault(); setSent(true); }}>
                          <div className="mb-3">
                            <Label htmlFor="email" className="form-label">E-posta</Label>
                            <Input id="email" name="email" type="email" required />
                          </div>
                          <Button color="success" className="w-100" type="submit">Sıfırlama bağlantısı gönder</Button>
                        </Form>
                      )}
                      <div className="mt-4 text-center">
                        <Link href="/login" className="text-primary">Girişe dön</Link>
                      </div>
                    </div>
                  </Col>
                </Row>
              </Card>
            </Col>
          </Row>
        </Container>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — `/forgot-password` present.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/middleware.ts "apps/web/src/app/(auth)/forgot-password"
git commit -m "feat(web): public route allowlist, admin gating, forgot-password stub"
```

---

## Task 7: Remove theme customizer (RightSidebar)

**Files:** `apps/web/src/layouts/Layouts/index.tsx`

- [ ] **Step 1: Remove the RightSidebar import and render**

In `apps/web/src/layouts/Layouts/index.tsx`, delete the import line
`import RightSidebar from "@common/RightSidebar";` and remove the `<RightSidebar />`
element from the returned JSX (it sits after the closing `</div>` of `#layout-wrapper`).

- [ ] **Step 2: Build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — no RightSidebar rendered; the right-side theme panel no longer auto-opens.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/layouts/Layouts/index.tsx
git commit -m "feat(web): remove theme customizer (RightSidebar) from layout"
```

---

## Task 8: Admin mode — menu switch + topbar toggle + admin pages

**Files:** `apps/web/src/layouts/Layouts/LayoutMenuData.tsx`, `apps/web/src/components/layout/AdminToggleButton.tsx`, `apps/web/src/layouts/Layouts/Header.tsx`, `apps/web/src/app/(with-layout)/admin/{tenants,users,settings}/page.tsx`

- [ ] **Step 1: Switch the sidebar menu by pathname**

Replace `apps/web/src/layouts/Layouts/LayoutMenuData.tsx` with:

```tsx
"use client";
import React from "react";
import { usePathname } from "next/navigation";

const Navdata = () => {
  const pathname = usePathname();
  const isAdmin = (pathname ?? "").startsWith("/admin");

  const appMenu: any = [
    { label: "Menü", isHeader: true },
    { id: "dashboard", label: "Kontrol Paneli", icon: "ri-dashboard-2-line", link: "/dashboard" },
    { id: "suppliers", label: "Tedarikçiler", icon: "ri-truck-line", link: "/suppliers" },
    { id: "imports", label: "İçe Aktarma", icon: "ri-download-cloud-2-line", link: "/imports" },
    { id: "rules", label: "Kurallar", icon: "ri-git-branch-line", link: "/rules" },
    { id: "matching", label: "Eşleştirme", icon: "ri-link", link: "/matching" },
    { id: "products", label: "Ürünler", icon: "ri-price-tag-3-line", link: "/products" },
    { id: "channels", label: "Kanallar", icon: "ri-store-2-line", link: "/channels" },
    { id: "settings", label: "Ayarlar", icon: "ri-settings-3-line", link: "/settings" },
  ];

  const adminMenu: any = [
    { label: "Yönetim", isHeader: true },
    { id: "admin-tenants", label: "Tenant'lar", icon: "ri-building-2-line", link: "/admin/tenants" },
    { id: "admin-users", label: "Kullanıcılar", icon: "ri-team-line", link: "/admin/users" },
    { id: "admin-settings", label: "Genel Ayarlar", icon: "ri-settings-3-line", link: "/admin/settings" },
  ];

  const menuItems = isAdmin ? adminMenu : appMenu;
  return <React.Fragment>{menuItems}</React.Fragment>;
};

export default Navdata;
```

- [ ] **Step 2: Create the admin toggle button**

```tsx
// apps/web/src/components/layout/AdminToggleButton.tsx
"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

export default function AdminToggleButton() {
  const { data } = useSession();
  const isPlatformAdmin = (data?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin;
  const pathname = usePathname() ?? "";
  if (!isPlatformAdmin) return null;

  const inAdmin = pathname.startsWith("/admin");
  const href = inAdmin ? "/dashboard" : "/admin/tenants";
  const label = inAdmin ? "Panele Geri Dön" : "Yönetim";

  return (
    <div className="header-item d-flex align-items-center">
      <Link href={href} className="btn btn-soft-primary btn-sm">
        <i className="ri-shield-user-line align-middle me-1"></i>
        {label}
      </Link>
    </div>
  );
}
```

- [ ] **Step 3: Render the toggle in the topbar (before TenantSwitcher)**

In `apps/web/src/layouts/Layouts/Header.tsx`, add the import:

```tsx
import AdminToggleButton from "@/components/layout/AdminToggleButton";
```
and place `<AdminToggleButton />` immediately before the `{/* TenantSwitcher */}` block:

```tsx
              {/* AdminToggleButton */}
              <AdminToggleButton />

              {/* TenantSwitcher */}
```

- [ ] **Step 4: Create admin placeholder pages**

```tsx
// apps/web/src/app/(with-layout)/admin/tenants/page.tsx
export default function AdminTenantsPage() {
  return (
    <div className="page-content"><div className="container-fluid">
      <h4 className="mb-3">Tenant'lar</h4>
      <p className="text-muted">Platform genelindeki kiracıların yönetimi (yakında).</p>
    </div></div>
  );
}
```

```tsx
// apps/web/src/app/(with-layout)/admin/users/page.tsx
export default function AdminUsersPage() {
  return (
    <div className="page-content"><div className="container-fluid">
      <h4 className="mb-3">Kullanıcılar</h4>
      <p className="text-muted">Platform genelindeki kullanıcıların yönetimi (yakında).</p>
    </div></div>
  );
}
```

```tsx
// apps/web/src/app/(with-layout)/admin/settings/page.tsx
export default function AdminSettingsPage() {
  return (
    <div className="page-content"><div className="container-fluid">
      <h4 className="mb-3">Genel Ayarlar</h4>
      <p className="text-muted">Platform ayarları (yakında).</p>
    </div></div>
  );
}
```

- [ ] **Step 5: Make the seeded user a platform admin (so the button is testable)**

In `packages/db/src/seed.ts`, set the owner user as platform admin. After the user is created/fetched, ensure `isPlatformAdmin` is true:

```ts
  if (user && !user.isPlatformAdmin) {
    await db.update(schema.users).set({ isPlatformAdmin: true }).where(eq(schema.users.id, user.id));
  }
```
(Place this just after the `user` is resolved, before the membership block. Add `import` of `schema` already present.)

Then re-seed:

Run: `DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db seed`
Expected: prints the seed line; `boss@acme.com` is now a platform admin.

- [ ] **Step 6: Build + manual smoke**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — routes include `/admin/tenants`, `/admin/users`, `/admin/settings`.

Manual: `pnpm --filter @velocity/web dev`; log in as `boss@acme.com / pw12345`. The topbar shows **Yönetim**. Click it → URL `/admin/tenants`, sidebar shows the admin menu, button now reads **Panele Geri Dön**. Click it → back to `/dashboard`, app menu restored.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/layouts/Layouts/LayoutMenuData.tsx apps/web/src/components/layout/AdminToggleButton.tsx apps/web/src/layouts/Layouts/Header.tsx "apps/web/src/app/(with-layout)/admin" packages/db/src/seed.ts
git commit -m "feat(web): platform admin mode (menu switch + Yönetim/Panele Geri Dön toggle)"
```

---

## Done criteria

- Public site (`/`, `/hakkimizda`, `/fiyatlandirma`, `/iletisim`) reachable without auth, with nav + footer.
- Registration creates a tenant + owner + consent rows and signs the user in to `/dashboard`; required-consent and password-match validation enforced.
- Theme customizer no longer auto-opens after login.
- Platform admin sees a **Yönetim** button that switches to the admin menu/area and toggles to **Panele Geri Dön**; non-admins cannot reach `/admin/*`.
- `@velocity/db` + `@velocity/auth` tests green (incl. new registration tests).
