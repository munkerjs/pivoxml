# Velocity Foundation Core — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Velocity monorepo with local infrastructure and a tested, two-layer tenant-isolated data layer (scoped client + Postgres RLS).

**Architecture:** Turborepo + pnpm monorepo. A `packages/db` package owns the Drizzle schema, migrations, and a tenant-scoped client. Every tenant-owned table enforces PostgreSQL Row-Level Security; the scoped client wraps work in a transaction that sets `app.current_tenant_id`, so the database blocks cross-tenant access even if app code forgets a filter. Isolation is proven with Testcontainers-backed tests.

**Tech Stack:** pnpm 9, Turborepo, TypeScript 5, Node 20, Drizzle ORM + drizzle-kit, postgres.js, Vitest, @testcontainers/postgresql, Docker Compose (Postgres 16, Redis 7, Elasticsearch 8).

**Scope note:** This plan covers Foundation Core only (scaffold + infra + data/isolation layer). The application layer (Auth.js, RBAC, middleware, panel shell, BullMQ wiring, Super Admin) is a separate follow-up plan that builds on this one.

---

## File Structure

| File | Responsibility |
|------|----------------|
| `package.json` (root) | Workspace scripts, devDeps (turbo, typescript, vitest) |
| `pnpm-workspace.yaml` | Declares `apps/*` and `packages/*` |
| `turbo.json` | Task pipeline (build, test, lint) |
| `tsconfig.base.json` | Shared compiler options |
| `.nvmrc` | Pins Node 20 |
| `docker-compose.yml` | Postgres + Redis + Elasticsearch for local/VPS |
| `.env.example` | Documents required env vars |
| `packages/db/package.json` | db package manifest |
| `packages/db/drizzle.config.ts` | drizzle-kit config (schema path, migrations dir) |
| `packages/db/src/schema/foundation.ts` | Foundation tables (tenants, users, memberships, invitations, auth, audit_logs, job_runs) |
| `packages/db/src/schema/index.ts` | Re-exports all schema |
| `packages/db/src/client.ts` | Connection + `getDb()` (admin) + `withTenant()` (scoped) |
| `packages/db/src/migrate.ts` | Programmatic migration runner |
| `packages/db/migrations/*.sql` | Generated schema migrations |
| `packages/db/migrations/rls/0000_rls.sql` | Hand-written RLS enable + policies |
| `packages/db/test/helpers/pgContainer.ts` | Testcontainers Postgres bootstrap + migrate |
| `packages/db/test/isolation.test.ts` | RLS cross-tenant isolation tests (gating) |
| `packages/db/test/scopedClient.test.ts` | `withTenant()` behavior tests |

---

## Task 1: Monorepo scaffold

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.nvmrc`

- [ ] **Step 1: Create `.nvmrc`**

```
20
```

- [ ] **Step 2: Create `pnpm-workspace.yaml`**

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

- [ ] **Step 3: Create root `package.json`**

```json
{
  "name": "velocity",
  "private": true,
  "packageManager": "pnpm@9.12.0",
  "engines": { "node": ">=20" },
  "scripts": {
    "build": "turbo run build",
    "test": "turbo run test",
    "lint": "turbo run lint",
    "db:generate": "pnpm --filter @velocity/db generate",
    "db:migrate": "pnpm --filter @velocity/db migrate"
  },
  "devDependencies": {
    "turbo": "^2.1.0",
    "typescript": "^5.6.0"
  }
}
```

- [ ] **Step 4: Create `turbo.json`**

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**", ".next/**"] },
    "test": { "dependsOn": ["^build"] },
    "lint": {}
  }
}
```

- [ ] **Step 5: Create `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "resolveJsonModule": true,
    "isolatedModules": true
  }
}
```

- [ ] **Step 6: Verify install works**

Run: `pnpm install`
Expected: Lockfile created, no errors. (No workspace packages yet — that's fine.)

- [ ] **Step 7: Commit**

```bash
git add .nvmrc pnpm-workspace.yaml package.json turbo.json tsconfig.base.json pnpm-lock.yaml
git commit -m "chore: scaffold pnpm + turborepo monorepo"
```

---

## Task 2: Local infrastructure (Docker Compose)

**Files:**
- Create: `docker-compose.yml`, `.env.example`

- [ ] **Step 1: Create `docker-compose.yml`**

```yaml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: velocity
      POSTGRES_PASSWORD: velocity
      POSTGRES_DB: velocity
    ports: ["5432:5432"]
    volumes: ["pgdata:/var/lib/postgresql/data"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U velocity"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7
    ports: ["6379:6379"]
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 5s
      retries: 10

  elasticsearch:
    image: elasticsearch:8.15.0
    environment:
      discovery.type: single-node
      xpack.security.enabled: "false"
      ES_JAVA_OPTS: "-Xms512m -Xmx512m"
    ports: ["9200:9200"]

volumes:
  pgdata:
```

- [ ] **Step 2: Create `.env.example`**

```
# Postgres
DATABASE_URL=postgres://velocity:velocity@localhost:5432/velocity

# Redis
REDIS_URL=redis://localhost:6379

# Elasticsearch
ELASTICSEARCH_URL=http://localhost:9200

# Secret encryption (AES-256-GCM) — 32-byte base64 key (used in later plans)
ENCRYPTION_KEY=
```

- [ ] **Step 3: Verify Postgres comes up healthy**

Run: `docker compose up -d postgres && docker compose ps`
Expected: `postgres` shows status `healthy` (give it a few seconds).

- [ ] **Step 4: Commit**

```bash
git add docker-compose.yml .env.example
git commit -m "chore: add local infra (postgres, redis, elasticsearch)"
```

---

## Task 3: `packages/db` package skeleton

**Files:**
- Create: `packages/db/package.json`, `packages/db/tsconfig.json`, `packages/db/drizzle.config.ts`, `packages/db/vitest.config.ts`

- [ ] **Step 1: Create `packages/db/package.json`**

```json
{
  "name": "@velocity/db",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "scripts": {
    "generate": "drizzle-kit generate",
    "migrate": "tsx src/migrate.ts",
    "test": "vitest run",
    "build": "tsc --noEmit"
  },
  "dependencies": {
    "drizzle-orm": "^0.36.0",
    "postgres": "^3.4.4"
  },
  "devDependencies": {
    "@testcontainers/postgresql": "^10.13.0",
    "drizzle-kit": "^0.28.0",
    "tsx": "^4.19.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Create `packages/db/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src", "drizzle.config.ts"]
}
```

- [ ] **Step 3: Create `packages/db/src/index.ts` (placeholder)**

```ts
export const DB_PACKAGE = "@velocity/db";
```

- [ ] **Step 4: Create `packages/db/drizzle.config.ts`**

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://velocity:velocity@localhost:5433/velocity",
  },
});
```

- [ ] **Step 5: Create `packages/db/vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
```

- [ ] **Step 6: Install deps**

Run: `pnpm install`
Expected: `@velocity/db` deps resolve, no errors.

- [ ] **Step 7: Commit**

```bash
git add packages/db pnpm-lock.yaml
git commit -m "chore(db): scaffold @velocity/db package"
```

---

## Task 4: Foundation schema

**Files:**
- Create: `packages/db/src/schema/foundation.ts`, `packages/db/src/schema/index.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Create `packages/db/src/schema/foundation.ts`**

```ts
import {
  pgTable, uuid, text, timestamp, jsonb, boolean, pgEnum, uniqueIndex, index,
} from "drizzle-orm/pg-core";

export const tenantStatus = pgEnum("tenant_status", ["active", "suspended"]);
export const memberRole = pgEnum("member_role", ["owner", "admin", "operator", "viewer"]);
export const membershipStatus = pgEnum("membership_status", ["active", "invited", "disabled"]);
export const jobStatus = pgEnum("job_status", ["queued", "running", "succeeded", "failed"]);

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  status: tenantStatus("status").notNull().default("active"),
  settings: jsonb("settings").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  slugUq: uniqueIndex("tenants_slug_uq").on(t.slug),
}));

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  name: text("name"),
  passwordHash: text("password_hash"),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  emailUq: uniqueIndex("users_email_uq").on(t.email),
}));

export const memberships = pgTable("memberships", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: memberRole("role").notNull().default("viewer"),
  status: membershipStatus("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniqMember: uniqueIndex("memberships_tenant_user_uq").on(t.tenantId, t.userId),
  byUser: index("memberships_user_idx").on(t.userId),
}));

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: memberRole("role").notNull().default("viewer"),
  token: text("token").notNull(),
  invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tokenUq: uniqueIndex("invitations_token_uq").on(t.token),
  byTenant: index("invitations_tenant_idx").on(t.tenantId),
}));

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  meta: jsonb("meta").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("audit_logs_tenant_idx").on(t.tenantId),
}));

export const jobRuns = pgTable("job_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  status: jobStatus("status").notNull().default("queued"),
  stats: jsonb("stats").notNull().default({}),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byTenant: index("job_runs_tenant_idx").on(t.tenantId),
}));
```

> Note: Auth.js adapter tables (`sessions`, `accounts`, `verification_tokens`) are added in the follow-up application-layer plan alongside the Auth.js Drizzle adapter, to keep their column shapes aligned with the adapter version.

- [ ] **Step 2: Create `packages/db/src/schema/index.ts`**

```ts
export * from "./foundation";
```

- [ ] **Step 3: Replace `packages/db/src/index.ts`**

```ts
export * as schema from "./schema";
export { getDb, withTenant, closeDb } from "./client";
```

> This import of `./client` will resolve after Task 6. If you run `tsc` now it will fail — that is expected until Task 6 is complete. Do not run the build verification until then.

- [ ] **Step 4: Generate the migration**

Run: `pnpm --filter @velocity/db generate`
Expected: A new SQL file appears under `packages/db/migrations/` containing `CREATE TABLE tenants ...` etc.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/schema packages/db/src/index.ts packages/db/migrations
git commit -m "feat(db): add foundation schema + initial migration"
```

---

## Task 5: RLS policies migration

**Files:**
- Create: `packages/db/migrations/rls/0000_rls.sql`

- [ ] **Step 1: Create `packages/db/migrations/rls/0000_rls.sql`**

```sql
-- Enable Row-Level Security and add tenant-scoping policies.
-- The scoped client sets app.current_tenant_id per transaction (SET LOCAL via set_config).
-- Tables WITHOUT a tenant_id (tenants, users) are intentionally excluded:
--   * `tenants` is filtered by application/admin logic.
--   * `users` are global accounts (a user can belong to many tenants).

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['memberships','invitations','audit_logs','job_runs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid)
      WITH CHECK (tenant_id = current_setting('app.current_tenant_id', true)::uuid);
    $f$, t);
  END LOOP;
END $$;
```

> `current_setting('app.current_tenant_id', true)` returns NULL when unset (the `true` = missing_ok), so an unscoped connection sees zero rows rather than erroring — a safe default. `FORCE ROW LEVEL SECURITY` ensures the policy applies even to the table owner.

- [ ] **Step 2: Commit**

```bash
git add packages/db/migrations/rls/0000_rls.sql
git commit -m "feat(db): add RLS enable + tenant isolation policies"
```

---

## Task 6: Connection + scoped client + migration runner

**Files:**
- Create: `packages/db/src/client.ts`, `packages/db/src/migrate.ts`

- [ ] **Step 1: Create `packages/db/src/client.ts`**

```ts
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

let sqlClient: ReturnType<typeof postgres> | null = null;
let db: Database | null = null;

function connectionUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

/** Admin (unscoped) database handle. With RLS, tenant-owned tables return no rows
 * unless a tenant context is set, so use `withTenant` for tenant data. */
export function getDb(url: string = connectionUrl()): Database {
  if (!db) {
    sqlClient = postgres(url, { max: 10 });
    db = drizzle(sqlClient, { schema });
  }
  return db;
}

/** Run `fn` inside a transaction scoped to `tenantId`. Sets app.current_tenant_id
 * locally so Postgres RLS policies filter every query to that tenant. */
export async function withTenant<T>(
  tenantId: string,
  fn: (tx: Database) => Promise<T>,
  database: Database = getDb(),
): Promise<T> {
  return database.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.current_tenant_id', ${tenantId}, true)`,
    );
    return fn(tx as unknown as Database);
  });
}

export async function closeDb(): Promise<void> {
  if (sqlClient) {
    await sqlClient.end();
    sqlClient = null;
    db = null;
  }
}
```

- [ ] **Step 2: Create `packages/db/src/migrate.ts`**

```ts
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Apply Drizzle schema migrations, then the hand-written RLS migration. */
export async function runMigrations(url: string): Promise<void> {
  const client = postgres(url, { max: 1 });
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: join(__dirname, "../migrations") });
  const rls = readFileSync(join(__dirname, "../migrations/rls/0000_rls.sql"), "utf8");
  await client.unsafe(rls);
  await client.end();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  runMigrations(url).then(
    () => { console.log("migrations applied"); process.exit(0); },
    (e) => { console.error(e); process.exit(1); },
  );
}
```

- [ ] **Step 3: Verify build passes (schema + client now resolve)**

Run: `pnpm --filter @velocity/db build`
Expected: PASS (no TypeScript errors).

- [ ] **Step 4: Apply migrations against local Postgres**

Run: `docker compose up -d postgres && DATABASE_URL=postgres://velocity:velocity@localhost:5433/velocity pnpm --filter @velocity/db migrate`
Expected: prints `migrations applied`.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/client.ts packages/db/src/migrate.ts
git commit -m "feat(db): add connection, tenant-scoped client, migration runner"
```

---

## Task 7: Test harness — Testcontainers Postgres

**Files:**
- Create: `packages/db/test/helpers/pgContainer.ts`

- [ ] **Step 1: Create `packages/db/test/helpers/pgContainer.ts`**

```ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { runMigrations } from "../../src/migrate";
import { getDb, closeDb, type Database } from "../../src/client";

export interface TestDb {
  db: Database;
  url: string;
  stop: () => Promise<void>;
}

/** Start a throwaway Postgres, run all migrations (schema + RLS), return a connected db. */
export async function startTestDb(): Promise<TestDb> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer("postgres:16").start();
  const url = container.getConnectionUri();
  await runMigrations(url);
  process.env.DATABASE_URL = url;
  const db = getDb(url);
  return {
    db,
    url,
    stop: async () => { await closeDb(); await container.stop(); },
  };
}
```

- [ ] **Step 2: Verify the helper compiles**

Run: `pnpm --filter @velocity/db build`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add packages/db/test/helpers/pgContainer.ts
git commit -m "test(db): add Testcontainers Postgres helper"
```

---

## Task 8: RLS isolation tests (gating deliverable)

**Files:**
- Create: `packages/db/test/isolation.test.ts`, `packages/db/test/scopedClient.test.ts`

- [ ] **Step 1: Write the failing isolation test**

```ts
// packages/db/test/isolation.test.ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { withTenant } from "../src/client";
import { schema } from "../src";

let h: TestDb;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  h = await startTestDb();
  // Seed two tenants using the admin handle (tenants table has no RLS).
  const [a] = await h.db.insert(schema.tenants).values({ name: "A", slug: "a" }).returning();
  const [b] = await h.db.insert(schema.tenants).values({ name: "B", slug: "b" }).returning();
  tenantA = a.id;
  tenantB = b.id;
}, 120_000);

afterAll(async () => { await h.stop(); });

test("a write inside withTenant is tagged to that tenant and visible to it", async () => {
  await withTenant(tenantA, async (tx) => {
    await tx.insert(schema.auditLogs).values({ tenantId: tenantA, action: "ping" });
  });
  const rows = await withTenant(tenantA, (tx) => tx.select().from(schema.auditLogs));
  expect(rows).toHaveLength(1);
  expect(rows[0].action).toBe("ping");
});

test("tenant B cannot see tenant A's rows", async () => {
  const rows = await withTenant(tenantB, (tx) => tx.select().from(schema.auditLogs));
  expect(rows).toHaveLength(0);
});

test("RLS rejects writing a row for a different tenant than the active context", async () => {
  await expect(
    withTenant(tenantB, async (tx) => {
      // WITH CHECK should reject: active context is B, row claims A.
      await tx.insert(schema.auditLogs).values({ tenantId: tenantA, action: "evil" });
    }),
  ).rejects.toThrow();
});

test("an unscoped admin query sees no rows on RLS tables (no context set)", async () => {
  // No app.current_tenant_id set on this connection → policy yields zero rows.
  const rows = await h.db.execute(sql`select * from audit_logs`);
  expect(rows.length).toBe(0);
});
```

- [ ] **Step 2: Run it to verify the suite executes and fails where expected**

Run: `pnpm --filter @velocity/db test`
Expected: The suite runs. If `withTenant`/RLS are correct it PASSES; if RLS were missing, the "cannot see" and "rejects writing" tests would FAIL — confirming the tests actually exercise isolation. (If they fail, the bug is in Task 5/6, not the test.)

- [ ] **Step 3: Write the scoped-client behavior test**

```ts
// packages/db/test/scopedClient.test.ts
import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { withTenant } from "../src/client";
import { schema } from "../src";

let h: TestDb;
let tenant: string;

beforeAll(async () => {
  h = await startTestDb();
  const [t] = await h.db.insert(schema.tenants).values({ name: "T", slug: "t" }).returning();
  tenant = t.id;
}, 120_000);

afterAll(async () => { await h.stop(); });

test("withTenant returns the callback's value", async () => {
  const result = await withTenant(tenant, async () => 42);
  expect(result).toBe(42);
});

test("withTenant rolls back on error (no partial writes)", async () => {
  await expect(
    withTenant(tenant, async (tx) => {
      await tx.insert(schema.jobRuns).values({ tenantId: tenant, type: "x" });
      throw new Error("boom");
    }),
  ).rejects.toThrow("boom");

  const rows = await withTenant(tenant, (tx) => tx.select().from(schema.jobRuns));
  expect(rows).toHaveLength(0);
});
```

- [ ] **Step 4: Run the full db test suite**

Run: `pnpm --filter @velocity/db test`
Expected: PASS — all isolation and scoped-client tests green.

- [ ] **Step 5: Commit**

```bash
git add packages/db/test/isolation.test.ts packages/db/test/scopedClient.test.ts
git commit -m "test(db): prove tenant isolation via RLS + scoped client"
```

---

## Done criteria

- `pnpm install` clean; `docker compose up -d` brings Postgres healthy.
- `pnpm --filter @velocity/db migrate` applies schema + RLS.
- `pnpm --filter @velocity/db test` passes, including cross-tenant isolation tests.
- The data layer is ready for the application-layer plan (Auth.js, RBAC, middleware, panel shell, BullMQ) to build on.
