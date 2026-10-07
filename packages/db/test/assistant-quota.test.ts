import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from "@testcontainers/postgresql";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { closeDb, getDb, withTenant } from "../src/client";
import {
  beginAssistantTurn,
  deleteAssistantChat,
  finishAssistantTurn,
} from "../src/assistant-chat";
import { reserveAssistantCall } from "../src/assistant-quota";
import { countAiRequestsThisMonth } from "../src/ai";
import { reserveSeoCall } from "../src/seo";
let container: StartedPostgreSqlContainer;
let admin: ReturnType<typeof postgres>;
async function fixture(limit: number | null = 100) {
  const tid = randomUUID(),
    uid = randomUUID();
  await admin`insert into tenants(id,limit_overrides) values(${tid},${JSON.stringify({ maxAiRequestsPerMonth: limit })}::jsonb)`;
  await admin`insert into users(id) values(${uid})`;
  const turn = await beginAssistantTurn(tid, uid, {
    requestId: randomUUID(),
    message: "İncele",
  });
  return { tid, uid, ...turn };
}
async function seo(tid: string) {
  const planId = randomUUID(),
    itemId = randomUUID(),
    leaseToken = randomUUID();
  await admin`insert into seo_plans(id,tenant_id,name,status,config,selection) values(${planId},${tid},'SEO','running','{"budgetUsd":10}','{}')`;
  await admin`insert into seo_items(id,tenant_id,plan_id,msc_id,snapshot,due_at,scheduled_at,lease_token,lease_until)
    values(${itemId},${tid},${planId},${randomUUID()},'{}',now(),now(),${leaseToken},now()+interval '5 minutes')`;
  return {
    planId,
    itemId,
    leaseToken,
    key: randomUUID(),
    stage: "analysis" as const,
    reservedUsd: 0.01,
  };
}
beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16").start();
  process.env.DATABASE_URL = container.getConnectionUri();
  admin = postgres(process.env.DATABASE_URL, { onnotice: () => {} });
  await admin.unsafe(`create table tenants(id uuid primary key,limit_overrides jsonb); create table users(id uuid primary key); create role velocity_app nologin;
    create table ai_usage_logs(id uuid primary key default gen_random_uuid(),tenant_id uuid,feature text,status text,created_at timestamptz default now());
    create table growth_runs(id uuid primary key default gen_random_uuid(),tenant_id uuid,reserved_usd numeric default 0,created_at timestamptz default now());
    grant select on tenants,ai_usage_logs,growth_runs to velocity_app;`);
  for (const migration of [
    "0143_seo_plans",
    "0145_seo_plan_management",
    "0147_assistant_chat",
  ]) {
    await admin.unsafe(
      await readFile(
        new URL(`../migrations/${migration}.sql`, import.meta.url),
        "utf8",
      ),
    );
  }
  await admin.unsafe(await readFile(new URL("../migrations/0148_assistant_context.sql", import.meta.url), "utf8"));
  getDb();
});
afterAll(async () => {
  await closeDb();
  if (admin) await admin.end();
  if (container) await container.stop();
});

test("aynı tenant son aylık slotu farklı kullanıcılar arasında atomik paylaşır", async () => {
  const a = await fixture(1),
    otherUid = randomUUID();
  await admin`insert into users(id) values(${otherUid})`;
  const b = await beginAssistantTurn(a.tid, otherUid, {
    requestId: randomUUID(),
    message: "Diğer",
  });
  const result = await Promise.allSettled([
    reserveAssistantCall(a.tid, a.uid, a.turnId, a.leaseId),
    reserveAssistantCall(a.tid, otherUid, b.turnId, b.leaseId),
  ]);
  expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(result.filter((r) => r.status === "rejected")).toHaveLength(1);
  expect(await countAiRequestsThisMonth(a.tid)).toBe(1);
});

test("SEO ve asistan aynı aylık kotanın son slotunu birlikte aşamaz", async () => {
  const a = await fixture(1),
    seoInput = await seo(a.tid);
  const [assistant, seoResult] = await Promise.allSettled([
    reserveAssistantCall(a.tid, a.uid, a.turnId, a.leaseId),
    reserveSeoCall(a.tid, seoInput),
  ]);
  const accepted =
    Number(assistant.status === "fulfilled") +
    Number(seoResult.status === "fulfilled" && seoResult.value !== null);
  expect(accepted).toBe(1);
  expect(await countAiRequestsThisMonth(a.tid)).toBe(1);
});

test("rezervasyon geçerli kullanıcı/lease ister ve lease başına üç çağrıyı atomik sınırlar", async () => {
  const a = await fixture(),
    b = await fixture();
  await expect(
    reserveAssistantCall(a.tid, b.uid, a.turnId, a.leaseId),
  ).rejects.toThrow("süresi doldu");
  await expect(
    reserveAssistantCall(b.tid, a.uid, a.turnId, a.leaseId),
  ).rejects.toThrow("süresi doldu");
  await expect(
    reserveAssistantCall(a.tid, a.uid, a.turnId, randomUUID()),
  ).rejects.toThrow("süresi doldu");
  const result = await Promise.allSettled(
    Array.from({ length: 4 }, () =>
      reserveAssistantCall(a.tid, a.uid, a.turnId, a.leaseId),
    ),
  );
  expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(3);
  expect(await countAiRequestsThisMonth(a.tid)).toBe(3);
  expect(
    await withTenant(b.tid, (tx) =>
      tx.execute(
        sql`select id from assistant_ai_calls where tenant_id=${a.tid}::uuid`,
      ),
    ),
  ).toHaveLength(0);
  await expect(
    admin`insert into assistant_ai_calls(tenant_id,user_id,turn_id,lease_id) values(${a.tid},${b.uid},${a.turnId},${a.leaseId})`,
  ).rejects.toThrow();
  await admin`update assistant_turns set lease_until=now()-interval '1 second' where id=${b.turnId}`;
  await expect(
    reserveAssistantCall(b.tid, b.uid, b.turnId, b.leaseId),
  ).rejects.toThrow("süresi doldu");
});

test("başarısız ve silinmiş sohbetler harcanan rezervasyonları geri alamaz", async () => {
  const a = await fixture(1);
  await reserveAssistantCall(a.tid, a.uid, a.turnId, a.leaseId);
  await finishAssistantTurn(a.tid, a.uid, a.turnId, a.leaseId, {
    answer: "Hata",
    sources: [],
    observedAt: null,
    error: true,
  });
  await expect(
    reserveAssistantCall(a.tid, a.uid, a.turnId, a.leaseId),
  ).rejects.toThrow("süresi doldu");
  await deleteAssistantChat(a.tid, a.uid, a.conversationId);
  expect(await countAiRequestsThisMonth(a.tid)).toBe(1);
  const next = await beginAssistantTurn(a.tid, a.uid, {
    requestId: randomUUID(),
    message: "Yeni",
  });
  await expect(
    reserveAssistantCall(a.tid, a.uid, next.turnId, next.leaseId),
  ).rejects.toThrow("Aylık AI");
});

test("aylık sayı rezervasyonları ve diğer başarılı logları tek sayar", async () => {
  const a = await fixture(),
    other = await fixture();
  await reserveAssistantCall(a.tid, a.uid, a.turnId, a.leaseId);
  const seoInput = await seo(a.tid);
  expect(await reserveSeoCall(a.tid, seoInput)).not.toBeNull();
  await admin`insert into ai_usage_logs(tenant_id,feature,status) values
    (${a.tid},'assistant','ok'),(${a.tid},'seo-analysis','ok'),(${a.tid},'seo-generation','ok'),
    (${a.tid},'blog','ok'),(${a.tid},null,'ok'),(${a.tid},'blog','error'),(${other.tid},'blog','ok')`;
  await admin`insert into ai_usage_logs(tenant_id,feature,status,created_at) values(${a.tid},'blog','ok',date_trunc('month',now())-interval '1 day')`;
  expect(await countAiRequestsThisMonth(a.tid)).toBe(4);
  expect(await countAiRequestsThisMonth(other.tid)).toBe(1);
  await admin`update assistant_ai_calls set created_at=date_trunc('month',now())-interval '1 day' where tenant_id=${a.tid}`;
  expect(await countAiRequestsThisMonth(a.tid)).toBe(3);
});
