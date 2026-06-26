# Velzon Integration — Slice 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the placeholder `apps/web` with the Velzon admin theme, wired to our Auth.js (session-based, multi-tenant) backend, so a seeded user logs in through the Velzon UI and sees the Velzon shell with a Velocity menu, a topbar tenant switcher, and one tenant-scoped data read.

**Architecture:** Velzon's Next 16 app becomes `apps/web` inside the pnpm/turbo monorepo. We keep Velzon's shell + Redux `Layout` slice + SCSS, and graft in our `@velocity/db` / `@velocity/auth` packages and our Auth.js config. Velzon's mock auth (FakeBackend + `authUser` cookie + auth redux slice) is removed. Verification is mostly "build green + login smoke" because this is integration, not new unit logic.

**Tech Stack:** Next.js 16, React 19, Bootstrap 5 + reactstrap + SCSS, Redux Toolkit, Auth.js v5, `@node-rs/argon2`, Drizzle (`@velocity/db`).

**Scope note:** This is Slice 1 of the Velzon integration spec
(`docs/superpowers/specs/2026-06-26-velzon-frontend-integration-design.md`). Slice 2
(public site + registration + legal/consent) is a separate plan.

**Pre-req:** Docker infra up (`docker compose up -d`), DB migrated + seeded
(`boss@acme.com / pw12345`) from the Foundation App work.

---

## File map (key authored/edited files)

| File | Responsibility |
|------|----------------|
| `apps/web/**` | Velzon app (moved from `Next-TS/`) |
| `apps/web/package.json` | renamed `@velocity/web`, pnpm workspace deps, port 3100 |
| `apps/web/next.config.js` | + transpilePackages, argon2 external, serverExternalPackages |
| `apps/web/src/auth.config.ts` | Edge-safe Auth.js config (from Foundation App) |
| `apps/web/src/auth.ts` | Auth.js server instance (Credentials + our authenticate) |
| `apps/web/src/app/api/auth/[...nextauth]/route.ts` | Auth.js route handler |
| `apps/web/middleware.ts` | our session-based middleware (replaces Velzon's) |
| `apps/web/src/components/auth/Login.tsx` | rewired to `signIn` |
| `apps/web/src/components/ClientProviders.tsx` | drop FakeBackendProvider, add SessionProvider |
| `apps/web/src/slices/index.ts` | prune removed reducers |
| `apps/web/src/layouts/LayoutMenuData.tsx` | Velocity menu |
| `apps/web/src/components/layout/TenantSwitcher.tsx` | new topbar control |
| `apps/web/src/app/(with-layout)/dashboard/page.tsx` | tenant-scoped data read |

---

## Task 1: Move Velzon into `apps/web`

**Files:** replace `apps/web/*` with `Next-TS/*`.

- [ ] **Step 1: Remove the placeholder app and move Velzon in**

```bash
cd /Users/munker/Projects/velocity
git rm -r --quiet apps/web
mkdir -p apps/web
# Move Velzon contents (including dotfiles) into apps/web
shopt -s dotglob
git -C Next-TS rev-parse 2>/dev/null && echo "Next-TS is a repo" || true
mv Next-TS/* apps/web/ 2>/dev/null || true
mv Next-TS/.[!.]* apps/web/ 2>/dev/null || true
rmdir Next-TS 2>/dev/null || true
shopt -u dotglob
ls apps/web | head
```

- [ ] **Step 2: Drop Velzon's non-pnpm lockfiles and its own .env/.git remnants**

```bash
cd /Users/munker/Projects/velocity/apps/web
rm -f yarn.lock package-lock.json
rm -rf .git
# keep .env.example; remove a committed .env if present (we use our own)
rm -f .env
ls -a | grep -E "lock|env" || true
```

- [ ] **Step 3: Commit the raw move (before edits)**

```bash
cd /Users/munker/Projects/velocity
git add -A
git commit -q -m "chore(web): move Velzon theme into apps/web (raw, pre-integration)"
```

---

## Task 2: Make it a pnpm workspace package and install

**Files:** `apps/web/package.json`

- [ ] **Step 1: Rename the package, set port 3100, add workspace + auth deps**

Edit `apps/web/package.json`: set `"name": "@velocity/web"`, change `dev`/`start`
scripts to port 3100, and add these to `dependencies` (alphabetical, keep Velzon's):

```json
    "@node-rs/argon2": "^2.0.2",
    "@velocity/auth": "workspace:*",
    "@velocity/db": "workspace:*",
    "next-auth": "5.0.0-beta.25",
```

Set scripts:

```json
    "dev": "next dev --webpack -p 3100",
    "build": "next build --webpack",
    "start": "next start -p 3100",
```

- [ ] **Step 2: Install from the workspace root**

```bash
cd /Users/munker/Projects/velocity
pnpm install
```
Expected: resolves. If pnpm reports ignored build scripts, set each to `true`/`false` in
`pnpm-workspace.yaml` `allowBuilds:` (esbuild/sharp/etc. → `true`; native compiles you
don't need → `false`) and re-run `pnpm install`.

- [ ] **Step 3: Baseline build (Velzon's own mock auth still in place)**

```bash
cd /Users/munker/Projects/velocity
pnpm --filter @velocity/web build
```
Expected: PASS (Velzon ships `typescript.ignoreBuildErrors: true`). If specific demo
pages fail the *webpack* build (not TS), note them — they get pruned in Task 8. If a page
blocks the build now, delete that page's folder under `src/app/(with-layout)/` to proceed
and record it for Task 8.

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml pnpm-workspace.yaml
git commit -q -m "chore(web): join Velzon to pnpm workspace, port 3100"
```

---

## Task 3: Add our Auth.js config + route handler

**Files:** create `apps/web/src/auth.config.ts`, `apps/web/src/auth.ts`,
`apps/web/src/app/api/auth/[...nextauth]/route.ts`; edit `apps/web/next.config.js`.

- [ ] **Step 1: Create `apps/web/src/auth.config.ts`**

```ts
import type { NextAuthConfig } from "next-auth";
import type { MembershipInfo } from "@velocity/auth";

export const authConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [],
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
} satisfies NextAuthConfig;
```

- [ ] **Step 2: Create `apps/web/src/auth.ts`**

```ts
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getDb } from "@velocity/db";
import { authenticate } from "@velocity/auth";
import { authConfig } from "./auth.config";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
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
});
```

- [ ] **Step 3: Create `apps/web/src/app/api/auth/[...nextauth]/route.ts`**

```ts
import { handlers } from "@/auth";

export const { GET, POST } = handlers;
```

- [ ] **Step 4: Edit `apps/web/next.config.js` — add transpile + argon2 external**

Inside `nextConfig`, add `transpilePackages` and `serverExternalPackages`, and at the top
of the existing `webpack: config => {` body add the argon2 external:

```js
  transpilePackages: ["@velocity/db", "@velocity/auth"],
  serverExternalPackages: ["postgres"],
```
and within `webpack`, before `return config;`:
```js
    config.externals = config.externals || [];
    if (Array.isArray(config.externals)) {
      config.externals.push("@node-rs/argon2");
    }
```

- [ ] **Step 5: Build to confirm auth wiring compiles**

```bash
cd /Users/munker/Projects/velocity
pnpm --filter @velocity/web build
```
Expected: PASS (route `/api/auth/[...nextauth]` present).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/auth.config.ts apps/web/src/auth.ts "apps/web/src/app/api" apps/web/next.config.js
git commit -q -m "feat(web): add Auth.js config, route handler, argon2 externals"
```

---

## Task 4: Replace middleware + remove FakeBackend; prune mock-auth from the store

**Files:** `apps/web/middleware.ts`, `apps/web/src/components/ClientProviders.tsx`,
`apps/web/src/slices/index.ts`.

- [ ] **Step 1: Replace `apps/web/middleware.ts`**

```ts
import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import type { MembershipInfo } from "@velocity/auth";

const { auth } = NextAuth(authConfig);

// Public (no session required). Slice 2 adds the marketing + register + legal paths.
const PUBLIC_PREFIXES = ["/login", "/api/auth"];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (!req.auth) return NextResponse.redirect(new URL("/login", req.nextUrl));
  // Active-tenant presence check (membership list lives in the session).
  const memberships = (req.auth.user as { memberships?: MembershipInfo[] }).memberships ?? [];
  if (memberships.length === 0) return NextResponse.redirect(new URL("/login", req.nextUrl));
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|assets|.*\\..*).*)"],
};
```

- [ ] **Step 2: Edit `ClientProviders.tsx` — drop FakeBackendProvider, add SessionProvider**

```tsx
"use client";

import React from "react";
import { SessionProvider } from "next-auth/react";
import { Providers } from "@/providers";
import { Toaster } from "react-hot-toast";

export default function ClientProviders({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <Providers>
        {children}
        <Toaster position="top-right" />
      </Providers>
    </SessionProvider>
  );
}
```

- [ ] **Step 3: Prune mock-auth reducers from `src/slices/index.ts`**

Remove these imports and their entries from the `combineReducers({...})` call:
`authReducer` (`./auth/authSlice`), `LoginReducer` (`./auth/login/reducer`),
`AccountReducer` (`./auth/register/reducer`), `ForgetPasswordReducer`
(`./auth/forgetpwd/reducer`), `ProfileReducer` (`./auth/profile/reducer`).
Keep `LayoutReducer` (theme engine) and all non-auth feature reducers. Leave the
`src/slices/auth/**` thunk files on disk for now (referenced files are removed from the
store; unused files are deleted in Task 8).

- [ ] **Step 4: Delete the FakeBackend provider file**

```bash
rm -f apps/web/src/components/providers/FakeBackendProvider.tsx
```

- [ ] **Step 5: Build**

```bash
cd /Users/munker/Projects/velocity
pnpm --filter @velocity/web build
```
Expected: PASS. If a removed reducer is still imported by a demo page, that page is pruned
in Task 8 — delete it now to proceed and record it.

- [ ] **Step 6: Commit**

```bash
git add apps/web/middleware.ts apps/web/src/components/ClientProviders.tsx apps/web/src/slices/index.ts
git commit -q -m "feat(web): session-based middleware, drop mock backend/auth from store"
```

---

## Task 5: Rewire Velzon's Login to our signIn

**Files:** `apps/web/src/components/auth/Login.tsx`.

- [ ] **Step 1: Replace the component body to call `signIn`**

```tsx
"use client";
import React, { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

const Login = () => {
  const router = useRouter();
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await signIn("credentials", {
      email: formData.email,
      password: formData.password,
      redirect: false,
    });
    setLoading(false);
    if (res?.error) {
      setError("Geçersiz e-posta veya şifre.");
      return;
    }
    router.push("/dashboard");
  };

  return (
    <div className="auth-form-container">
      <h2 className="text-2xl font-bold mb-6">Giriş</h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <p style={{ color: "#dc3545" }}>{error}</p>}
        <div>
          <label htmlFor="email" className="block text-sm font-medium mb-1">E-posta</label>
          <input type="email" id="email" name="email" value={formData.email}
            onChange={handleChange}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            required />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium mb-1">Şifre</label>
          <input type="password" id="password" name="password" value={formData.password}
            onChange={handleChange}
            className="w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            required />
        </div>
        <button type="submit" disabled={loading}
          className="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 transition-colors">
          {loading ? "Giriş yapılıyor…" : "Giriş yap"}
        </button>
      </form>
    </div>
  );
};

export default Login;
```

- [ ] **Step 2: Build + login smoke**

```bash
cd /Users/munker/Projects/velocity
pnpm --filter @velocity/web build
# Smoke: start dev, log in via the credentials callback, confirm session.
(cd apps/web && AUTH_SECRET=dev-secret DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm dev >/tmp/vweb.log 2>&1 &) ; \
until curl -s -o /dev/null http://localhost:3100/login; do sleep 2; done ; \
JAR=/tmp/vjar.txt; rm -f $JAR; \
CSRF=$(curl -s -c $JAR http://localhost:3100/api/auth/csrf | sed 's/.*"csrfToken":"\([^"]*\)".*/\1/'); \
curl -s -o /dev/null -w "login=%{http_code}\n" -b $JAR -c $JAR -d "csrfToken=$CSRF" -d "email=boss@acme.com" -d "password=pw12345" -d "redirect=false" http://localhost:3100/api/auth/callback/credentials; \
curl -s -b $JAR http://localhost:3100/api/auth/session; echo; \
lsof -ti:3100 | xargs kill 2>/dev/null
```
Expected: `login=302` (or 200) and a session JSON containing `boss@acme.com` + memberships.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/auth/Login.tsx
git commit -q -m "feat(web): rewire Velzon login to Auth.js signIn"
```

---

## Task 6: Velocity sidebar menu

**Files:** `apps/web/src/layouts/LayoutMenuData.tsx`.

- [ ] **Step 1: Replace the menu items array with the Velocity menu**

Replace the exported menu data so the sidebar shows our sections. Keep Velzon's
expected item shape (`id`, `label`, `icon`, `link`, `stateVariables`, `click`, and
`subItems` where needed). Minimal flat version:

```tsx
"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const Navdata = () => {
  const router = useRouter();
  const [isDashboard, setIsDashboard] = useState(false);
  // (Velzon expects a hook returning { props } with menuItems.)

  const menuItems: any = [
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

  return <>{menuItems}</>;
};

export default Navdata;
```

> Check the real `LayoutMenuData.tsx` export signature first (it returns either an array
> or a hook with `props`). Match it exactly — keep the surrounding hook logic Velzon
> relies on, replacing only the items array. If the file exports a function returning
> `{ props: menuItems }`, keep that shape and replace only `menuItems`.

- [ ] **Step 2: Build**

```bash
cd /Users/munker/Projects/velocity
pnpm --filter @velocity/web build
```
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/layouts/LayoutMenuData.tsx
git commit -q -m "feat(web): Velocity sidebar menu"
```

---

## Task 7: Topbar tenant switcher + tenant-scoped dashboard read

**Files:** create `apps/web/src/components/layout/TenantSwitcher.tsx`; edit
`apps/web/src/layouts/Layouts/Header.tsx`; edit
`apps/web/src/app/(with-layout)/dashboard/page.tsx`.

- [ ] **Step 1: Create `TenantSwitcher.tsx` (client)**

```tsx
"use client";
import { useSession } from "next-auth/react";

type Membership = { tenantId: string; tenantSlug: string; role: string };

export default function TenantSwitcher() {
  const { data } = useSession();
  const memberships = ((data?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  if (memberships.length === 0) return null;
  return (
    <div className="ms-1 header-item d-flex align-items-center">
      <select className="form-select form-select-sm" defaultValue={memberships[0].tenantSlug}>
        {memberships.map((m) => (
          <option key={m.tenantSlug} value={m.tenantSlug}>{m.tenantSlug}</option>
        ))}
      </select>
    </div>
  );
}
```

> The switcher is display-only this slice (single active tenant from the session).
> Wiring it to actually change the active tenant is a later task.

- [ ] **Step 2: Render it in `Header.tsx`**

Import it and place `<TenantSwitcher />` inside the header's right-hand items container
(near the profile dropdown). Add at the top:
```tsx
import TenantSwitcher from "@/components/layout/TenantSwitcher";
```
and render `<TenantSwitcher />` just before the profile dropdown element in the JSX.

- [ ] **Step 3: Make the dashboard read tenant-scoped data**

Replace `apps/web/src/app/(with-layout)/dashboard/page.tsx` with a server component that
proves the wiring:

```tsx
import { auth } from "@/auth";
import { withTenant, schema } from "@velocity/db";

type Membership = { tenantId: string; tenantSlug: string; role: string };

export default async function DashboardPage() {
  const session = await auth();
  const memberships = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  const active = memberships[0];

  let jobRunCount = 0;
  if (active) {
    const rows = await withTenant(active.tenantId, (tx) => tx.select().from(schema.jobRuns));
    jobRunCount = rows.length;
  }

  return (
    <div className="page-content">
      <div className="container-fluid">
        <h4 className="mb-3">Kontrol Paneli</h4>
        <p className="text-muted">
          Aktif tenant: <strong>{active?.tenantSlug ?? "—"}</strong> · Rol: {active?.role ?? "—"}
        </p>
        <p className="text-muted">Bu tenant için iş kaydı (job_runs): <strong>{jobRunCount}</strong></p>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Build + smoke (authed dashboard)**

```bash
cd /Users/munker/Projects/velocity
pnpm --filter @velocity/web build
```
Expected: PASS. Then manually: `pnpm --filter @velocity/web dev`, log in at
`http://localhost:3100/login` with `boss@acme.com` / `pw12345`, confirm the Velzon shell
renders with the Velocity menu, the topbar shows the tenant switcher (`acme`), and the
dashboard shows "Aktif tenant: acme · Rol: owner".

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/layout/TenantSwitcher.tsx apps/web/src/layouts/Layouts/Header.tsx "apps/web/src/app/(with-layout)/dashboard/page.tsx"
git commit -q -m "feat(web): topbar tenant switcher + tenant-scoped dashboard read"
```

---

## Task 8: Prune bloat

**Files:** delete unused deps/pages/slices.

- [ ] **Step 1: Remove unused heavy deps from `apps/web/package.json`**

Remove `firebase` and `react-router-dom` from dependencies (Auth.js + App Router replace
them). Leave chart/table/form libs (used by components we keep).

- [ ] **Step 2: Delete demo route groups we don't need**

Delete the demo page folders under `apps/web/src/app/(with-layout)/` that are clearly
irrelevant to Velocity and any recorded in earlier tasks as build-blockers, e.g.:

```bash
cd /Users/munker/Projects/velocity/apps/web/src/app/\(with-layout\)
rm -rf apps-crypto-* apps-nft-* apps-job-* dashboard-crypto dashboard-nft dashboard-job \
       dashboard-blog apps-chat apps-mailbox apps-email-* apps-calendar* apps-todo \
       apps-tasks-* apps-tickets-* apps-crm-* dashboard-crm dashboard-projects apps-projects-*
```
Keep: `dashboard`, `dashboard-analytics`, `dashboard-ecommerce`, `apps-ecommerce-*`
(ecommerce components are useful reference), `charts`, `forms`, `icons`, `pages`,
`profile`, `starter`. Adjust if any kept page imports a deleted slice — delete that page
too or keep its slice.

- [ ] **Step 3: Delete the now-unused mock auth slices and FakeBackend remnants**

```bash
cd /Users/munker/Projects/velocity/apps/web/src/slices
rm -rf auth/login auth/register auth/forgetpwd auth/profile auth/authSlice.ts
```
If `slices/index.ts` or any kept file still imports these, remove those imports.

- [ ] **Step 4: Reinstall + build**

```bash
cd /Users/munker/Projects/velocity
pnpm install
pnpm --filter @velocity/web build
```
Expected: PASS with a smaller dependency tree and fewer routes.

- [ ] **Step 5: Run the full repo test suite (packages unaffected, must stay green)**

```bash
pnpm test
```
Expected: `@velocity/db` (6) + `@velocity/auth` (10) still pass.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -q -m "chore(web): prune Velzon demo pages, mock-auth slices, unused deps"
```

---

## Done criteria

- `apps/web` is Velzon, in the pnpm monorepo, building green; `pnpm dev` serves port 3100.
- Login via Velzon's UI uses Auth.js; session-based middleware protects routes; logout works.
- Authenticated user sees the Velzon shell with the Velocity menu and a topbar tenant switcher.
- The dashboard reads tenant-scoped data via `withTenant` (proves RLS wiring).
- Bloat pruned; `@velocity/db` + `@velocity/auth` tests still green.
- Ready for Slice 2 (public site + registration + legal/consent).
