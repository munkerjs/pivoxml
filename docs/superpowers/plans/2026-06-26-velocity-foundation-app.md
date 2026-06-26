# Velocity Foundation App Layer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A runnable Next.js panel (`pnpm dev`) where a seeded user can log in and reach a tenant dashboard at `/t/[slug]/dashboard`, with path-based tenant routing and membership enforcement.

**Architecture:** A new `apps/web` Next.js (App Router) app and a `packages/auth` package. Auth uses Auth.js v5 Credentials provider with **JWT sessions** (no database-session/adapter tables yet — deferred until OAuth). The JWT carries the user's id, platform-admin flag, and their tenant memberships (slug + role). Middleware resolves `/t/[slug]` and rejects users with no membership in that tenant. Pure logic (password hashing, RBAC permission map, tenant-access resolution, credential verification) lives in `packages/auth` and is unit-tested; pages are verified by `next build` + a manual run.

**Tech Stack:** Next.js 15 (App Router, React 19), Tailwind CSS 3.4, Auth.js v5 (`next-auth@5` beta), `@node-rs/argon2` (prebuilt, no C toolchain), Drizzle (`@velocity/db`), Vitest + Testcontainers.

**Scope note:** Builds on the merged Foundation Core (`@velocity/db`). This plan delivers a runnable, log-in-able app. Deferred to later plans: full panel nav/settings/invitations CRUD, OAuth + Auth.js adapter tables, BullMQ/worker wiring, shadcn/ui component library setup (we use plain Tailwind here to stay minimal).

---

## File Structure

| File | Responsibility |
|------|----------------|
| `packages/auth/package.json` | auth package manifest (depends on `@velocity/db`, `@node-rs/argon2`) |
| `packages/auth/tsconfig.json` | extends base |
| `packages/auth/vitest.config.ts` | test config (serial, long timeouts for Testcontainers) |
| `packages/auth/src/password.ts` | `hashPassword` / `verifyPassword` (argon2) |
| `packages/auth/src/rbac.ts` | role→permission map + `can()` |
| `packages/auth/src/tenantAccess.ts` | pure `resolveTenantAccess()` |
| `packages/auth/src/authenticate.ts` | `authenticate()` — verify email+password against DB, return principal |
| `packages/auth/src/types.ts` | `Principal`, `MembershipInfo`, `Permission`, `Role` types |
| `packages/auth/src/index.ts` | re-exports |
| `packages/auth/test/*.test.ts` | unit tests |
| `apps/web/package.json` | Next.js app manifest |
| `apps/web/next.config.mjs` | `transpilePackages` for workspace packages |
| `apps/web/tsconfig.json`, `postcss.config.mjs`, `tailwind.config.ts` | tooling |
| `apps/web/app/globals.css` | Tailwind entry |
| `apps/web/app/layout.tsx` | root layout |
| `apps/web/app/page.tsx` | public landing |
| `apps/web/auth.ts` | Auth.js v5 config (`handlers`, `auth`, `signIn`, `signOut`) |
| `apps/web/app/api/auth/[...nextauth]/route.ts` | Auth.js route handler |
| `apps/web/app/login/page.tsx` | login form (server action) |
| `apps/web/middleware.ts` | auth + tenant resolution |
| `apps/web/app/t/[slug]/layout.tsx` | tenant shell (top bar, sign-out, tenant switcher) |
| `apps/web/app/t/[slug]/dashboard/page.tsx` | placeholder dashboard |
| `packages/db/src/seed.ts` | dev seed: one tenant + owner user |

---

## Task 1: Scaffold runnable Next.js app

**Files:**
- Create: `apps/web/package.json`, `apps/web/next.config.mjs`, `apps/web/tsconfig.json`, `apps/web/postcss.config.mjs`, `apps/web/tailwind.config.ts`, `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `apps/web/app/page.tsx`

- [ ] **Step 1: Create `apps/web/package.json`**

```json
{
  "name": "@velocity/web",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev -p 3000",
    "build": "next build",
    "start": "next start -p 3000",
    "lint": "next lint"
  },
  "dependencies": {
    "@velocity/auth": "workspace:*",
    "@velocity/db": "workspace:*",
    "next": "^15.0.0",
    "next-auth": "5.0.0-beta.25",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@types/node": "^22.7.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "autoprefixer": "^10.4.20",
    "postcss": "^8.4.47",
    "tailwindcss": "^3.4.14",
    "typescript": "^5.6.0"
  }
}
```

- [ ] **Step 2: Create `apps/web/next.config.mjs`**

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@velocity/db", "@velocity/auth"],
};

export default nextConfig;
```

- [ ] **Step 3: Create `apps/web/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "preserve",
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] },
    "noEmit": true,
    "incremental": true
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 4: Create `apps/web/postcss.config.mjs`**

```js
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
```

- [ ] **Step 5: Create `apps/web/tailwind.config.ts`**

```ts
import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}"],
  theme: { extend: {} },
  plugins: [],
} satisfies Config;
```

- [ ] **Step 6: Create `apps/web/app/globals.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

- [ ] **Step 7: Create `apps/web/app/layout.tsx`**

```tsx
import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "Velocity", description: "Multi-supplier e-commerce orchestration" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 8: Create `apps/web/app/page.tsx`**

```tsx
export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4">
      <h1 className="text-3xl font-bold">Velocity</h1>
      <p className="text-gray-600">Çok tedarikçili e-ticaret orkestrasyon platformu</p>
      <a href="/login" className="px-4 py-2 rounded bg-black text-white">Giriş</a>
    </main>
  );
}
```

- [ ] **Step 9: Install and verify build**

Run: `pnpm install && pnpm --filter @velocity/web build`
Expected: Next build completes; output lists route `/` and `/login` is not yet present (that's fine — added in Task 4). If `@node-rs/argon2`/`next` trigger build-script approval prompts, add the package name to `allowBuilds:` in `pnpm-workspace.yaml` set to `true` and re-run `pnpm install`.

- [ ] **Step 10: Manually confirm dev server (optional but recommended)**

Run: `pnpm --filter @velocity/web dev` then open `http://localhost:3000`.
Expected: Landing page with "Velocity" heading. Stop the server (Ctrl+C) before continuing.

- [ ] **Step 11: Commit**

```bash
git add apps/web pnpm-lock.yaml pnpm-workspace.yaml
git commit -m "feat(web): scaffold runnable Next.js app"
```

---

## Task 2: Auth package — password hashing + RBAC (TDD)

**Files:**
- Create: `packages/auth/package.json`, `packages/auth/tsconfig.json`, `packages/auth/vitest.config.ts`, `packages/auth/src/types.ts`, `packages/auth/src/password.ts`, `packages/auth/src/rbac.ts`, `packages/auth/test/password.test.ts`, `packages/auth/test/rbac.test.ts`

- [ ] **Step 1: Create `packages/auth/package.json`**

```json
{
  "name": "@velocity/auth",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "scripts": { "test": "vitest run", "build": "tsc --noEmit" },
  "dependencies": {
    "@node-rs/argon2": "^2.0.2",
    "@velocity/db": "workspace:*",
    "drizzle-orm": "^0.36.0"
  },
  "devDependencies": {
    "@types/node": "^22.7.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Create `packages/auth/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `packages/auth/vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { testTimeout: 120_000, hookTimeout: 120_000, fileParallelism: false },
});
```

- [ ] **Step 4: Create `packages/auth/src/types.ts`**

```ts
export type Role = "owner" | "admin" | "operator" | "viewer";

export type Permission =
  | "tenant:manage"
  | "users:manage"
  | "suppliers:manage"
  | "rules:manage"
  | "matching:approve"
  | "channels:manage"
  | "channels:publish"
  | "products:read";

export interface MembershipInfo {
  tenantId: string;
  tenantSlug: string;
  role: Role;
}

export interface Principal {
  userId: string;
  email: string;
  isPlatformAdmin: boolean;
  memberships: MembershipInfo[];
}
```

- [ ] **Step 5: Write the failing password test**

```ts
// packages/auth/test/password.test.ts
import { expect, test } from "vitest";
import { hashPassword, verifyPassword } from "../src/password";

test("hashPassword produces a verifiable hash", async () => {
  const hash = await hashPassword("s3cret!");
  expect(hash).not.toBe("s3cret!");
  expect(await verifyPassword(hash, "s3cret!")).toBe(true);
});

test("verifyPassword rejects a wrong password", async () => {
  const hash = await hashPassword("s3cret!");
  expect(await verifyPassword(hash, "wrong")).toBe(false);
});
```

- [ ] **Step 6: Run it to verify it fails**

Run: `pnpm --filter @velocity/auth test password`
Expected: FAIL — cannot find module `../src/password`.

- [ ] **Step 7: Implement `packages/auth/src/password.ts`**

```ts
import { hash, verify } from "@node-rs/argon2";

export function hashPassword(plain: string): Promise<string> {
  return hash(plain);
}

export async function verifyPassword(hashed: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashed, plain);
  } catch {
    return false;
  }
}
```

- [ ] **Step 8: Run the password test to verify it passes**

Run: `pnpm --filter @velocity/auth test password`
Expected: PASS (2 tests). If `@node-rs/argon2` needs build approval, add it to `allowBuilds: { "@node-rs/argon2": true }` and re-run `pnpm install`.

- [ ] **Step 9: Write the failing RBAC test**

```ts
// packages/auth/test/rbac.test.ts
import { expect, test } from "vitest";
import { can } from "../src/rbac";

test("owner can manage users", () => {
  expect(can("owner", "users:manage")).toBe(true);
});

test("operator can approve matching but not manage channels", () => {
  expect(can("operator", "matching:approve")).toBe(true);
  expect(can("operator", "channels:manage")).toBe(false);
});

test("viewer can only read products", () => {
  expect(can("viewer", "products:read")).toBe(true);
  expect(can("viewer", "rules:manage")).toBe(false);
});
```

- [ ] **Step 10: Run it to verify it fails**

Run: `pnpm --filter @velocity/auth test rbac`
Expected: FAIL — cannot find module `../src/rbac`.

- [ ] **Step 11: Implement `packages/auth/src/rbac.ts`**

```ts
import type { Permission, Role } from "./types";

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: [
    "tenant:manage", "users:manage", "suppliers:manage", "rules:manage",
    "matching:approve", "channels:manage", "channels:publish", "products:read",
  ],
  admin: [
    "suppliers:manage", "rules:manage", "matching:approve",
    "channels:manage", "channels:publish", "products:read",
  ],
  operator: ["matching:approve", "products:read"],
  viewer: ["products:read"],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
```

- [ ] **Step 12: Run the RBAC test to verify it passes**

Run: `pnpm --filter @velocity/auth test rbac`
Expected: PASS (3 tests).

- [ ] **Step 13: Create `packages/auth/src/index.ts`**

```ts
export * from "./types";
export { hashPassword, verifyPassword } from "./password";
export { can } from "./rbac";
export { resolveTenantAccess } from "./tenantAccess";
export { authenticate } from "./authenticate";
```

> `./tenantAccess` and `./authenticate` are added in Tasks 3 and 5. Type-checking `index.ts` will fail until then — do not run `build` on this package until Task 5.

- [ ] **Step 14: Commit**

```bash
git add packages/auth pnpm-lock.yaml pnpm-workspace.yaml
git commit -m "feat(auth): add password hashing and RBAC permission map"
```

---

## Task 3: Tenant-access resolution (TDD)

**Files:**
- Create: `packages/auth/src/tenantAccess.ts`, `packages/auth/test/tenantAccess.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// packages/auth/test/tenantAccess.test.ts
import { expect, test } from "vitest";
import { resolveTenantAccess } from "../src/tenantAccess";
import type { MembershipInfo } from "../src/types";

const memberships: MembershipInfo[] = [
  { tenantId: "t1", tenantSlug: "acme", role: "owner" },
  { tenantId: "t2", tenantSlug: "globex", role: "viewer" },
];

test("returns the matching membership for an accessible slug", () => {
  expect(resolveTenantAccess(memberships, "globex")).toEqual({
    tenantId: "t2", tenantSlug: "globex", role: "viewer",
  });
});

test("returns null when the user has no membership in the slug", () => {
  expect(resolveTenantAccess(memberships, "initech")).toBeNull();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @velocity/auth test tenantAccess`
Expected: FAIL — cannot find module `../src/tenantAccess`.

- [ ] **Step 3: Implement `packages/auth/src/tenantAccess.ts`**

```ts
import type { MembershipInfo } from "./types";

/** Return the membership for `slug` if the principal belongs to it, else null. */
export function resolveTenantAccess(
  memberships: MembershipInfo[],
  slug: string,
): MembershipInfo | null {
  return memberships.find((m) => m.tenantSlug === slug) ?? null;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @velocity/auth test tenantAccess`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/auth/src/tenantAccess.ts packages/auth/test/tenantAccess.test.ts
git commit -m "feat(auth): add tenant-access resolution"
```

---

## Task 4: Credential authentication against the DB (TDD)

**Files:**
- Create: `packages/auth/src/authenticate.ts`, `packages/auth/test/authenticate.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// packages/auth/test/authenticate.test.ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "../../db/test/helpers/pgContainer";
import { schema } from "@velocity/db";
import { authenticate } from "../src/authenticate";
import { hashPassword } from "../src/password";

let h: TestDb;

beforeAll(async () => {
  h = await startTestDb();
  const [tenant] = await h.db.insert(schema.tenants)
    .values({ name: "Acme", slug: "acme" }).returning();
  const [user] = await h.db.insert(schema.users)
    .values({ email: "boss@acme.com", name: "Boss", passwordHash: await hashPassword("pw12345") })
    .returning();
  await h.db.insert(schema.memberships)
    .values({ tenantId: tenant.id, userId: user.id, role: "owner" });
}, 120_000);

afterAll(async () => { await h.stop(); });

test("authenticate returns a principal for valid credentials", async () => {
  const principal = await authenticate(h.db, "boss@acme.com", "pw12345");
  expect(principal).not.toBeNull();
  expect(principal!.email).toBe("boss@acme.com");
  expect(principal!.memberships).toEqual([
    expect.objectContaining({ tenantSlug: "acme", role: "owner" }),
  ]);
});

test("authenticate returns null for a wrong password", async () => {
  expect(await authenticate(h.db, "boss@acme.com", "nope")).toBeNull();
});

test("authenticate returns null for an unknown email", async () => {
  expect(await authenticate(h.db, "ghost@acme.com", "pw12345")).toBeNull();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @velocity/auth test authenticate`
Expected: FAIL — cannot find module `../src/authenticate`.

- [ ] **Step 3: Implement `packages/auth/src/authenticate.ts`**

```ts
import { eq } from "drizzle-orm";
import { schema, type Database } from "@velocity/db";
import { verifyPassword } from "./password";
import type { Principal } from "./types";

/** Verify email+password against the DB. Returns a Principal (with memberships)
 * or null. Uses the admin db handle: users/memberships/tenants are read across
 * tenants here because this runs before a tenant context exists. */
export async function authenticate(
  db: Database,
  email: string,
  password: string,
): Promise<Principal | null> {
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!user || !user.passwordHash) return null;
  if (!(await verifyPassword(user.passwordHash, password))) return null;

  const rows = await db
    .select({
      tenantId: schema.memberships.tenantId,
      tenantSlug: schema.tenants.slug,
      role: schema.memberships.role,
    })
    .from(schema.memberships)
    .innerJoin(schema.tenants, eq(schema.memberships.tenantId, schema.tenants.id))
    .where(eq(schema.memberships.userId, user.id));

  return {
    userId: user.id,
    email: user.email,
    isPlatformAdmin: user.isPlatformAdmin,
    memberships: rows.map((r) => ({ tenantId: r.tenantId, tenantSlug: r.tenantSlug, role: r.role })),
  };
}
```

> `db.query.users` requires the schema be passed to drizzle — it already is in `getDb` (`drizzle(sqlClient, { schema })`), so the query API is available.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @velocity/auth test authenticate`
Expected: PASS (3 tests).

- [ ] **Step 5: Type-check the whole auth package**

Run: `pnpm --filter @velocity/auth build`
Expected: PASS (now that all modules referenced by `index.ts` exist).

- [ ] **Step 6: Commit**

```bash
git add packages/auth/src/authenticate.ts packages/auth/test/authenticate.test.ts
git commit -m "feat(auth): add DB credential authentication"
```

---

## Task 5: Auth.js wiring + login page

**Files:**
- Create: `apps/web/auth.ts`, `apps/web/app/api/auth/[...nextauth]/route.ts`, `apps/web/app/login/page.tsx`
- Create: `apps/web/.env.example`

- [ ] **Step 1: Create `apps/web/.env.example`**

```
AUTH_SECRET=replace-with-an-openssl-rand-hex-32
DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity
```

- [ ] **Step 2: Create `apps/web/auth.ts`**

```ts
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getDb } from "@velocity/db";
import { authenticate, type MembershipInfo } from "@velocity/auth";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (creds) => {
        const email = creds?.email as string | undefined;
        const password = creds?.password as string | undefined;
        if (!email || !password) return null;
        const principal = await authenticate(getDb(), email, password);
        if (!principal) return null;
        return {
          id: principal.userId,
          email: principal.email,
          isPlatformAdmin: principal.isPlatformAdmin,
          memberships: principal.memberships,
        };
      },
    }),
  ],
  callbacks: {
    jwt: ({ token, user }) => {
      if (user) {
        token.isPlatformAdmin = (user as { isPlatformAdmin: boolean }).isPlatformAdmin;
        token.memberships = (user as { memberships: MembershipInfo[] }).memberships;
      }
      return token;
    },
    session: ({ session, token }) => {
      (session.user as { id?: string }).id = token.sub as string;
      (session.user as { isPlatformAdmin?: boolean }).isPlatformAdmin =
        token.isPlatformAdmin as boolean;
      (session.user as { memberships?: MembershipInfo[] }).memberships =
        (token.memberships as MembershipInfo[]) ?? [];
      return session;
    },
  },
});
```

- [ ] **Step 3: Create `apps/web/app/api/auth/[...nextauth]/route.ts`**

```ts
import { handlers } from "@/auth";

export const { GET, POST } = handlers;
```

- [ ] **Step 4: Create `apps/web/app/login/page.tsx`**

```tsx
import { redirect } from "next/navigation";
import { signIn } from "@/auth";

// Next.js 15: searchParams is a Promise and must be awaited.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  async function login(formData: FormData) {
    "use server";
    const email = String(formData.get("email"));
    const password = String(formData.get("password"));
    try {
      await signIn("credentials", { email, password, redirectTo: "/" });
    } catch (e) {
      // Auth.js throws a redirect on success; rethrow it.
      if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
      redirect("/login?error=1");
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center">
      <form action={login} className="flex flex-col gap-3 w-72">
        <h1 className="text-xl font-bold">Velocity — Giriş</h1>
        {error && <p className="text-red-600 text-sm">Geçersiz e-posta veya şifre.</p>}
        <input name="email" type="email" placeholder="E-posta" required className="border rounded px-3 py-2" />
        <input name="password" type="password" placeholder="Şifre" required className="border rounded px-3 py-2" />
        <button type="submit" className="bg-black text-white rounded px-3 py-2">Giriş yap</button>
      </form>
    </main>
  );
}
```

- [ ] **Step 5: Verify build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — routes include `/login` and `/api/auth/[...nextauth]`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/auth.ts "apps/web/app/api" apps/web/app/login apps/web/.env.example
git commit -m "feat(web): wire Auth.js credentials login"
```

---

## Task 6: Tenant routing, dashboard, seed, and end-to-end check

**Files:**
- Create: `apps/web/middleware.ts`, `apps/web/app/t/[slug]/layout.tsx`, `apps/web/app/t/[slug]/dashboard/page.tsx`, `packages/db/src/seed.ts`
- Modify: `packages/db/package.json` (add `seed` script)

- [ ] **Step 1: Create `apps/web/middleware.ts`**

```ts
import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { resolveTenantAccess, type MembershipInfo } from "@velocity/auth";

export default auth((req) => {
  const { pathname } = req.nextUrl;
  if (!pathname.startsWith("/t/")) return NextResponse.next();

  if (!req.auth) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }
  const slug = pathname.split("/")[2];
  const memberships = (req.auth.user as { memberships?: MembershipInfo[] }).memberships ?? [];
  if (!resolveTenantAccess(memberships, slug)) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }
  return NextResponse.next();
});

export const config = { matcher: ["/t/:path*"] };
```

- [ ] **Step 2: Create `apps/web/app/t/[slug]/layout.tsx`**

```tsx
import type { ReactNode } from "react";
import { auth, signOut } from "@/auth";
import { redirect } from "next/navigation";
import { resolveTenantAccess, type MembershipInfo } from "@velocity/auth";

export default async function TenantLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params; // Next.js 15: params is a Promise.
  const session = await auth();
  if (!session) redirect("/login");
  const memberships = (session.user as { memberships?: MembershipInfo[] }).memberships ?? [];
  const access = resolveTenantAccess(memberships, slug);
  if (!access) redirect("/");

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between border-b px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="font-bold">Velocity</span>
          <select defaultValue={slug} className="border rounded px-2 py-1 text-sm">
            {memberships.map((m) => (
              <option key={m.tenantSlug} value={m.tenantSlug}>{m.tenantSlug}</option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-gray-600">{session.user?.email} · {access.role}</span>
          <form action={async () => { "use server"; await signOut({ redirectTo: "/login" }); }}>
            <button className="underline">Çıkış</button>
          </form>
        </div>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
```

> The tenant switcher `<select>` is static here (changing it does nothing yet); wiring it to navigate is part of the later panel-shell plan. Kept minimal intentionally.

- [ ] **Step 3: Create `apps/web/app/t/[slug]/dashboard/page.tsx`**

```tsx
export default async function Dashboard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; // Next.js 15: params is a Promise.
  return (
    <section>
      <h1 className="text-2xl font-bold mb-2">Kontrol Paneli</h1>
      <p className="text-gray-600">Tenant: <strong>{slug}</strong></p>
      <p className="text-gray-500 mt-4">Modüller (tedarikçiler, kurallar, eşleştirme, ürünler, kanallar) yakında.</p>
    </section>
  );
}
```

- [ ] **Step 4: Create `packages/db/src/seed.ts`**

```ts
import { eq } from "drizzle-orm";
import { getDb, closeDb } from "./client";
import * as schema from "./schema";

/** Dev seed: one tenant (acme) + an owner user (boss@acme.com / pw12345). Idempotent. */
async function seed(): Promise<void> {
  const db = getDb();
  const { hashPassword } = await import("@velocity/auth");

  let tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.slug, "acme") });
  if (!tenant) {
    [tenant] = await db.insert(schema.tenants).values({ name: "Acme", slug: "acme" }).returning();
  }

  let user = await db.query.users.findFirst({ where: eq(schema.users.email, "boss@acme.com") });
  if (!user) {
    [user] = await db.insert(schema.users).values({
      email: "boss@acme.com",
      name: "Boss",
      passwordHash: await hashPassword("pw12345"),
    }).returning();
  }

  const membership = await db.query.memberships.findFirst({
    where: eq(schema.memberships.userId, user.id),
  });
  if (!membership) {
    await db.insert(schema.memberships).values({
      tenantId: tenant.id, userId: user.id, role: "owner",
    });
  }

  console.log("seeded: tenant=acme user=boss@acme.com password=pw12345");
}

seed().then(() => closeDb()).then(() => process.exit(0)).catch((e) => {
  console.error(e); process.exit(1);
});
```

- [ ] **Step 5: Add the `seed` script to `packages/db/package.json`**

Add to the `"scripts"` block (after `"migrate"`):

```json
    "seed": "tsx src/seed.ts",
```

Also add `@velocity/auth` to `packages/db` dependencies (the seed imports it):

```json
  "dependencies": {
    "@velocity/auth": "workspace:*",
    "drizzle-orm": "^0.36.0",
    "postgres": "^3.4.4"
  },
```

> `@velocity/auth` already depends on `@velocity/db`; importing it back here only in the seed script (not in the library entry) avoids a real cycle in shipped code.

- [ ] **Step 6: Install, migrate, seed**

Run:
```bash
pnpm install
docker compose up -d postgres
DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db migrate
DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db seed
```
Expected: prints `seeded: tenant=acme user=boss@acme.com password=pw12345`.

- [ ] **Step 7: Verify build**

Run: `pnpm --filter @velocity/web build`
Expected: PASS — routes include `/t/[slug]/dashboard`.

- [ ] **Step 8: Manual end-to-end check**

Run (in one terminal): `cd apps/web && AUTH_SECRET=dev-secret-please-change DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm dev`
Then in the browser:
1. Open `http://localhost:3000` → landing page.
2. Click **Giriş**, log in with `boss@acme.com` / `pw12345`.
3. Manually navigate to `http://localhost:3000/t/acme/dashboard` → dashboard shows "Tenant: acme", top bar shows email + role + Çıkış.
4. Navigate to `http://localhost:3000/t/globex/dashboard` → redirected to `/` (no membership).
5. Click **Çıkış** → back to `/login`.

Stop the server before continuing.

- [ ] **Step 9: Commit**

```bash
git add apps/web/middleware.ts "apps/web/app/t" packages/db/src/seed.ts packages/db/package.json pnpm-lock.yaml
git commit -m "feat(web): add tenant routing, dashboard, and dev seed"
```

---

## Done criteria

- `pnpm dev` (in `apps/web`) serves the app.
- A seeded user logs in and reaches `/t/acme/dashboard`.
- Visiting a tenant the user has no membership in redirects away.
- All `@velocity/auth` unit tests pass; all packages type-check.
- Ready for the next plan: full panel shell (nav + settings + invitations), BullMQ/worker wiring, and shadcn/ui component library.
