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
  listAssistantChats,
  readAssistantChat,
  recordAssistantUsage,
} from "../src/assistant-chat";

let container: StartedPostgreSqlContainer;
let admin: ReturnType<typeof postgres>;
const tenant = randomUUID(),
  otherTenant = randomUUID();
const answer = { answer: "Yanıt", sources: [], observedAt: null };
async function user() {
  const uid = randomUUID();
  await admin`insert into users(id) values (${uid})`;
  return uid;
}
async function start(
  uid: string,
  conversationId?: string,
  requestId = randomUUID(),
  message = "Ürünleri incele",
) {
  return beginAssistantTurn(tenant, uid, {
    conversationId,
    requestId,
    message,
  });
}
beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:16").start();
  process.env.DATABASE_URL = container.getConnectionUri();
  admin = postgres(process.env.DATABASE_URL);
  await admin.unsafe(
    `create table tenants(id uuid primary key); create table users(id uuid primary key); create role velocity_app nologin;`,
  );
  await admin`insert into tenants(id) values (${tenant}), (${otherTenant})`;
  const migration = await readFile(
    new URL("../migrations/0147_assistant_chat.sql", import.meta.url),
    "utf8",
  );
  await admin.unsafe(migration);
  // Migration tekrar çalıştırılabilir olmalı.
  await admin.unsafe(migration);
  await admin.unsafe(await readFile(new URL("../migrations/0148_assistant_context.sql", import.meta.url), "utf8"));
  getDb();
});
afterAll(async () => {
  await closeDb();
  if (admin) await admin.end();
  if (container) await container.stop();
});

test("RLS kiracıyı, API kullanıcı sahipliğini ve FK konuşma kapsamını korur", async () => {
  const uid = await user(),
    otherUser = await user();
  const turn = await start(uid);
  expect(
    await readAssistantChat(tenant, otherUser, turn.conversationId),
  ).toBeNull();
  expect(
    await readAssistantChat(otherTenant, uid, turn.conversationId),
  ).toBeNull();
  expect(await listAssistantChats(tenant, otherUser)).toEqual([]);
  expect(await listAssistantChats(otherTenant, uid)).toEqual([]);
  const foreignRows = await withTenant(otherTenant, (tx) =>
    tx.execute(sql`select id from assistant_conversations`),
  );
  expect(foreignRows).toHaveLength(0);
  expect(
    await withTenant(otherTenant, (tx) =>
      tx.execute(sql`select id from assistant_turns`),
    ),
  ).toHaveLength(0);
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`set local role velocity_app`);
    await tx.execute(sql`select set_config('app.current_tenant_id','',true)`);
    expect(
      await tx.execute(sql`select id from assistant_conversations`),
    ).toHaveLength(0);
    expect(await tx.execute(sql`select id from assistant_turns`)).toHaveLength(
      0,
    );
  });
  await expect(
    withTenant(otherTenant, (tx) =>
      tx.execute(
        sql`insert into assistant_conversations(tenant_id,user_id,title) values(${tenant},${uid},'bad')`,
      ),
    ),
  ).rejects.toThrow();
  await expect(
    admin`insert into assistant_turns(tenant_id,user_id,conversation_id,request_id,question,lease_id,lease_until) values(${tenant},${otherUser},${turn.conversationId},${randomUUID()},'bad',${randomUUID()},now())`,
  ).rejects.toThrow();
  await expect(start(otherUser, turn.conversationId)).rejects.toThrow(
    "Sohbet bulunamadı",
  );
  await deleteAssistantChat(tenant, otherUser, turn.conversationId);
  expect(
    await readAssistantChat(tenant, uid, turn.conversationId),
  ).not.toBeNull();
  await finishAssistantTurn(tenant, uid, turn.turnId, turn.leaseId, answer);
  await deleteAssistantChat(otherTenant, uid, turn.conversationId);
  expect(
    await readAssistantChat(tenant, uid, turn.conversationId),
  ).not.toBeNull();
});

test("tamamlanan aynı requestId önbellekten döner ve farklı mesajı reddeder", async () => {
  const uid = await user(),
    requestId = randomUUID();
  const initial = await start(uid, undefined, requestId, "  Merhaba  ");
  await finishAssistantTurn(
    tenant,
    uid,
    initial.turnId,
    initial.leaseId,
    answer,
  );
  expect(
    await start(uid, initial.conversationId, requestId, "Merhaba"),
  ).toEqual({ ...initial, cached: true });
  await expect(
    start(uid, initial.conversationId, requestId, "Farklı mesaj"),
  ).rejects.toThrow("başka bir mesaj");
  const another = await start(uid);
  await finishAssistantTurn(
    tenant,
    uid,
    another.turnId,
    another.leaseId,
    answer,
  );
  await expect(
    start(uid, another.conversationId, requestId, "Merhaba"),
  ).rejects.toThrow("başka bir mesaj");
  expect(
    (await readAssistantChat(tenant, uid, initial.conversationId))?.turns,
  ).toHaveLength(1);
});

test("eşzamanlı başlangıçlardan yalnız biri çalışır; aktif konuşma silinemez", async () => {
  const uid = await user();
  const results = await Promise.allSettled([start(uid), start(uid)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  const success = results.find(
    (r) => r.status === "fulfilled",
  ) as PromiseFulfilledResult<Awaited<ReturnType<typeof start>>>;
  await expect(
    deleteAssistantChat(tenant, uid, success.value.conversationId),
  ).rejects.toThrow("Yanıt hazırlanırken");
  await expect(start(uid, success.value.conversationId)).rejects.toThrow(
    "Önceki yanıt",
  );
});

test("süresi dolan istek yeni lease ile denenir; eski ve yanlış lease yazamaz", async () => {
  const uid = await user(),
    requestId = randomUUID();
  const first = await start(uid, undefined, requestId);
  await admin`update assistant_turns set lease_until=now()-interval '1 second' where id=${first.turnId}`;
  const retry = await start(uid, first.conversationId, requestId);
  expect(retry.turnId).toBe(first.turnId);
  expect(retry.leaseId).not.toBe(first.leaseId);
  await expect(
    finishAssistantTurn(tenant, uid, first.turnId, first.leaseId, answer),
  ).rejects.toThrow("süresi doldu");
  await expect(
    recordAssistantUsage(tenant, uid, first.turnId, first.leaseId, {
      inputTokens: 10,
      outputTokens: 3,
      costUsd: 0.01,
    }),
  ).rejects.toThrow("süresi doldu");
  await expect(
    finishAssistantTurn(tenant, uid, retry.turnId, randomUUID(), answer),
  ).rejects.toThrow("süresi doldu");
  await finishAssistantTurn(tenant, uid, retry.turnId, retry.leaseId, {
    ...answer,
    error: true,
  });
  const third = await start(uid, retry.conversationId, requestId);
  await finishAssistantTurn(tenant, uid, third.turnId, third.leaseId, {
    ...answer,
    error: true,
  });
  await expect(start(uid, third.conversationId, requestId)).rejects.toThrow(
    "deneme sınırına",
  );
});

test("kullanım bilinen maliyeti toplar, bilinmeyen maliyeti sıfır gibi sunmaz", async () => {
  const uid = await user(),
    foreign = await user();
  const turn = await start(uid);
  await recordAssistantUsage(tenant, uid, turn.turnId, turn.leaseId, {
    inputTokens: 100,
    outputTokens: 20,
    costUsd: 0.012,
  });
  const known = (await readAssistantChat(tenant, uid, turn.conversationId))!
    .turns[0];
  expect(known.costKnown).toBe(true);
  expect(Number(known.costUsd)).toBeCloseTo(0.012);
  await recordAssistantUsage(tenant, uid, turn.turnId, turn.leaseId, {
    inputTokens: 50,
    outputTokens: 10,
    costUsd: null,
  });
  await recordAssistantUsage(tenant, uid, turn.turnId, turn.leaseId, {
    inputTokens: 10,
    outputTokens: 2,
    costUsd: 0.003,
  });
  await expect(
    recordAssistantUsage(tenant, foreign, turn.turnId, turn.leaseId, {
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 1,
    }),
  ).rejects.toThrow();
  await expect(
    recordAssistantUsage(tenant, uid, turn.turnId, turn.leaseId, {
      inputTokens: -1,
      outputTokens: 1,
      costUsd: 0,
    }),
  ).rejects.toThrow("Geçersiz");
  await expect(
    recordAssistantUsage(tenant, uid, turn.turnId, turn.leaseId, {
      inputTokens: 1,
      outputTokens: 1,
      costUsd: Infinity,
    }),
  ).rejects.toThrow("Geçersiz");
  const stored = (await readAssistantChat(tenant, uid, turn.conversationId))!
    .turns[0];
  expect(stored).toMatchObject({
    inputTokens: 160,
    outputTokens: 32,
    costKnown: false,
  });
  expect(Number(stored.costUsd)).toBeCloseTo(0.015);
  await finishAssistantTurn(tenant, uid, turn.turnId, turn.leaseId, answer);
  await expect(
    recordAssistantUsage(tenant, uid, turn.turnId, turn.leaseId, {
      inputTokens: 1,
      outputTokens: 1,
      costUsd: 0,
    }),
  ).rejects.toThrow();
});

test("saatlik 20 deneme sınırı ve 30 mesaj konuşma sınırı uygulanır", async () => {
  const uid = await user();
  const first = await start(uid);
  await finishAssistantTurn(tenant, uid, first.turnId, first.leaseId, answer);
  await admin`update assistant_turns set attempts=20 where id=${first.turnId}`;
  await expect(start(uid)).rejects.toThrow("Saatlik 20");
  await admin`update assistant_turns set updated_at=now()-interval '2 hours' where id=${first.turnId}`;
  await admin`insert into assistant_turns(tenant_id,user_id,conversation_id,request_id,question,lease_id,lease_until,status,updated_at)
    select ${tenant},${uid},${first.conversationId},gen_random_uuid(),'Eski mesaj',gen_random_uuid(),now()-interval '2 hours','completed',now()-interval '2 hours' from generate_series(1,29)`;
  expect(
    (await readAssistantChat(tenant, uid, first.conversationId))?.turns,
  ).toHaveLength(30);
  await expect(start(uid, first.conversationId)).rejects.toThrow("30 mesaja");
  expect((await start(uid)).cached).toBe(false);
});

test("süresi dolmuş lease yenilenmeden sonuç veya kullanım yazamaz", async () => {
  const uid = await user();
  const turn = await start(uid);
  await admin`update assistant_turns set lease_until=now()-interval '1 second' where id=${turn.turnId}`;
  await expect(
    finishAssistantTurn(tenant, uid, turn.turnId, turn.leaseId, answer),
  ).rejects.toThrow("süresi doldu");
  await expect(
    recordAssistantUsage(tenant, uid, turn.turnId, turn.leaseId, {
      inputTokens: 10,
      outputTokens: 1,
      costUsd: 0.01,
    }),
  ).rejects.toThrow("süresi doldu");
  const saved = (await readAssistantChat(tenant, uid, turn.conversationId))!
    .turns[0];
  expect(saved).toMatchObject({
    status: "running",
    answer: null,
    inputTokens: 0,
    outputTokens: 0,
  });
});

test("silme içeriği temizler, kotayı ve request kimliğini korur", async () => {
  const uid = await user(),
    requestId = randomUUID();
  const turn = await start(uid, undefined, requestId, "Özel kullanıcı mesajı");
  await recordAssistantUsage(tenant, uid, turn.turnId, turn.leaseId, {
    inputTokens: 30,
    outputTokens: 10,
    costUsd: 0.05,
  });
  await finishAssistantTurn(tenant, uid, turn.turnId, turn.leaseId, {
    ...answer,
    answer: "Özel yanıt",
  });
  await admin`update assistant_turns set attempts=20 where id=${turn.turnId}`;
  const [before] =
    await admin`select updated_at from assistant_turns where id=${turn.turnId}`;
  await deleteAssistantChat(tenant, uid, turn.conversationId);
  expect(await listAssistantChats(tenant, uid)).toEqual([]);
  expect(await readAssistantChat(tenant, uid, turn.conversationId)).toBeNull();
  const [chat] =
    await admin`select title,deleted_at from assistant_conversations where id=${turn.conversationId}`;
  expect(chat.title).toBe("");
  expect(chat.deleted_at).not.toBeNull();
  const [saved] =
    await admin`select * from assistant_turns where id=${turn.turnId}`;
  expect(saved).toMatchObject({
    question: "",
    answer: null,
    sources: [],
    attempts: 20,
    request_id: requestId,
    input_tokens: 30,
    output_tokens: 10,
  });
  expect(saved.updated_at).toEqual(before.updated_at);
  await expect(
    start(uid, undefined, requestId, "Özel kullanıcı mesajı"),
  ).rejects.toThrow("Sohbet bulunamadı");
  await expect(start(uid)).rejects.toThrow("Saatlik 20");
  // Kota dönemi geçse bile silinmiş konuşma yeniden kullanılamaz.
  await admin`update assistant_turns set updated_at=now()-interval '2 hours' where id=${turn.turnId}`;
  await expect(start(uid, turn.conversationId)).rejects.toThrow(
    "Sohbet bulunamadı",
  );
  await deleteAssistantChat(tenant, uid, turn.conversationId);
  expect(
    await admin`select id from assistant_turns where id=${turn.turnId}`,
  ).toHaveLength(1);
});

test('ekler ve model istek kimliğine bağlıdır, sohbet silinince içerik temizlenir', async () => {
  const uid = await user();
  const input = {requestId:randomUUID(), message:'Dosyayı incele', context:{modelId:randomUUID(),modelLabel:'Model',provider:'openai',responseStyle:'standard' as const,attachments:[{name:'x.txt',size:4,mimeType:'text/plain',sha256:'a'.repeat(64),text:'özel'}]}};
  const turn=await beginAssistantTurn(tenant,uid,input);
  await finishAssistantTurn(tenant,uid,turn.turnId,turn.leaseId,answer);
  const read=await readAssistantChat(tenant,uid,turn.conversationId);
  expect(read?.turns[0].context?.attachments[0].text).toBe('özel');
  await expect(beginAssistantTurn(tenant,uid,{...input,context:{...input.context,modelId:randomUUID()}})).rejects.toThrow('başka bir mesaj');
  await deleteAssistantChat(tenant,uid,turn.conversationId);
  const [stored]=await admin`select context from assistant_turns where id=${turn.turnId}`;
  expect(stored.context).toBeNull();
});

test('sohbetin toplam ek bütçesi yeni mesajla aşılamaz', async () => {
  const uid=await user();
  const context={modelId:randomUUID(),modelLabel:'M',provider:'openai',responseStyle:'standard' as const,attachments:[{name:'a.txt',size:30000,mimeType:'text/plain',sha256:'a'.repeat(64),text:'a'.repeat(30000)}]};
  const first=await beginAssistantTurn(tenant,uid,{requestId:randomUUID(),message:'İncele',context});
  await finishAssistantTurn(tenant,uid,first.turnId,first.leaseId,answer);
  await expect(beginAssistantTurn(tenant,uid,{conversationId:first.conversationId,requestId:randomUUID(),message:'Bir ek daha',context})).rejects.toThrow('dosya sınırı');
  expect((await readAssistantChat(tenant,uid,first.conversationId))?.turns).toHaveLength(1);
});
