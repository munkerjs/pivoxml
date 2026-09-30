import { randomUUID, createHash } from "node:crypto";
import { and, eq, desc, asc, sql, isNull } from "drizzle-orm";
import { withTenant } from "./client";
import {
  assistantConversations as chats,
  assistantTurns as turns,
} from "./schema/assistant";
import type { AssistantTurnContext } from "./assistant-context";
import type { AssistantSource } from "./assistant-tool-types";
const owner = (tid: string, uid: string) =>
  and(eq(chats.tenantId, tid), eq(chats.userId, uid), isNull(chats.deletedAt));
const turnOwner = (tid: string, uid: string) =>
  and(eq(turns.tenantId, tid), eq(turns.userId, uid));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(value: string) {
  if (!uuid.test(value)) throw new Error("Geçersiz sohbet kimliği.");
}
export async function listAssistantChats(tid: string, uid: string) {
  return withTenant(tid, (tx) =>
    tx
      .select({ id: chats.id, title: chats.title, updatedAt: chats.updatedAt })
      .from(chats)
      .where(owner(tid, uid))
      .orderBy(desc(chats.updatedAt))
      .limit(100),
  );
}
export async function readAssistantChat(
  tid: string,
  uid: string,
  chatId: string,
) {
  id(chatId);
  return withTenant(tid, async (tx) => {
    const [conversation] = await tx
      .select()
      .from(chats)
      .where(and(owner(tid, uid), eq(chats.id, chatId)))
      .limit(1);
    if (!conversation) return null;
    const messages = await tx
      .select()
      .from(turns)
      .where(and(turnOwner(tid, uid), eq(turns.conversationId, chatId)))
      .orderBy(asc(turns.createdAt))
      .limit(30);
    return { conversation, turns: messages };
  });
}
export async function deleteAssistantChat(
  tid: string,
  uid: string,
  chatId: string,
) {
  id(chatId);
  return withTenant(tid, async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${tid + ":" + uid}))`,
    );
    const [active] = await tx
      .select({ id: turns.id })
      .from(turns)
      .where(
        and(
          turnOwner(tid, uid),
          eq(turns.conversationId, chatId),
          eq(turns.status, "running"),
          sql`${turns.leaseUntil}>now()`,
        ),
      )
      .limit(1);
    if (active) throw new Error("Yanıt hazırlanırken sohbet silinemez.");
    // İçeriği sil, ücret/kota ve request kimliği kayıtlarını koru; sil-yeniden-dene kotayı sıfırlamamalı.
    const [deleted] = await tx
      .update(chats)
      .set({ title: "", deletedAt: new Date() })
      .where(and(owner(tid, uid), eq(chats.id, chatId)))
      .returning({ id: chats.id });
    if (deleted)
      await tx
        .update(turns)
        .set({ question: "", answer: null, sources: [], observedAt: null, context: null })
        .where(and(turnOwner(tid, uid), eq(turns.conversationId, chatId)));
  });
}
/** Ağ çağrısı sırasında transaction tutmaz; aynı kullanıcı ve request için çift ücretlemeyi engeller. */
export async function beginAssistantTurn(
  tid: string,
  uid: string,
  input: { conversationId?: string; requestId: string; message: string; context?: AssistantTurnContext },
) {
  id(input.requestId);
  if (input.conversationId) id(input.conversationId);
  if (
    typeof input.message !== "string" ||
    !input.message.trim() ||
    input.message.length > 4000
  )
    throw new Error("Mesaj 1–4000 karakter olmalı.");
  const question = input.message.trim();
  const context = input.context ?? null;
  if (context && (context.attachments.length > 3 || JSON.stringify(context).length > 9_000_000)) throw new Error("Geçersiz mesaj.");
  const fingerprint = (c: AssistantTurnContext | null) => c ? createHash("sha256").update(JSON.stringify([c.modelId,c.provider,c.responseStyle,c.attachments.map(a=>[a.name,a.sha256])])).digest("hex") : null;
  return withTenant(tid, async (tx) => {
    await tx.execute(sql`set local statement_timeout='5s'`);
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${tid + ":" + uid}))`,
    );
    const [existing] = await tx
      .select()
      .from(turns)
      .where(and(turnOwner(tid, uid), eq(turns.requestId, input.requestId)))
      .limit(1);
    if (existing) {
      const [chat] = await tx
        .select({ id: chats.id })
        .from(chats)
        .where(and(owner(tid, uid), eq(chats.id, existing.conversationId)))
        .limit(1);
      if (!chat) throw new Error("Sohbet bulunamadı.");
    }
    if (
      existing &&
      (existing.question !== question ||
        fingerprint(existing.context) !== fingerprint(context) ||
        (input.conversationId &&
          existing.conversationId !== input.conversationId))
    )
      throw new Error("Bu istek kimliği başka bir mesaj için kullanılmış.");
    if (existing?.status === "completed")
      return {
        cached: true as const,
        conversationId: existing.conversationId,
        turnId: existing.id,
        leaseId: existing.leaseId,
      };
    const [active] = await tx
      .select({ id: turns.id })
      .from(turns)
      .where(
        and(
          turnOwner(tid, uid),
          eq(turns.status, "running"),
          sql`${turns.leaseUntil}>now()`,
        ),
      )
      .limit(1);
    if (active)
      throw new Error("Önceki yanıt hazırlanıyor. Biraz sonra tekrar deneyin.");
    const [rate] = await tx
      .select({ n: sql<number>`coalesce(sum(${turns.attempts}),0)::int` })
      .from(turns)
      .where(
        and(
          turnOwner(tid, uid),
          sql`${turns.updatedAt}>now()-interval '1 hour'`,
        ),
      );
    if (Number(rate.n) >= 20)
      throw new Error(
        "Saatlik 20 mesaj deneme sınırına ulaştınız. Biraz sonra tekrar deneyin.",
      );
    if (existing && existing.attempts >= 3)
      throw new Error(
        "Bu mesaj için deneme sınırına ulaşıldı. Yeni mesaj gönderin.",
      );
    let chatId = existing?.conversationId ?? input.conversationId;
    if (chatId) {
      const [chat] = await tx
        .select({ id: chats.id })
        .from(chats)
        .where(and(owner(tid, uid), eq(chats.id, chatId)))
        .limit(1);
      if (!chat) throw new Error("Sohbet bulunamadı.");
      const [count] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(turns)
        .where(and(turnOwner(tid, uid), eq(turns.conversationId, chatId)));
      if (!existing && count.n >= 30)
        throw new Error("Bu sohbet 30 mesaja ulaştı. Yeni sohbet başlatın.");
    } else {
      const [chat] = await tx
        .insert(chats)
        .values({ tenantId: tid, userId: uid, title: question.slice(0, 100) })
        .returning({ id: chats.id });
      chatId = chat.id;
    }
    if (context?.attachments.length && !existing) {
      const previous = await tx.select({context:turns.context}).from(turns).where(and(turnOwner(tid,uid),eq(turns.conversationId,chatId)));
      const attachments = [...previous.flatMap(t=>t.context?.attachments ?? []), ...context.attachments];
      if (attachments.length > 10 || attachments.reduce((n,a)=>n+a.size,0)>6*1024*1024 || attachments.reduce((n,a)=>n+(a.text?.length ?? 0),0)>40000)
        throw new Error("Sohbetin dosya sınırı doldu. Dosyalar için yeni sohbet başlatın.");
    }
    const leaseId = randomUUID(),
      leaseUntil = new Date(Date.now() + 360_000);
    let turnId: string;
    if (existing) {
      await tx
        .update(turns)
        .set({
          status: "running",
          leaseId,
          leaseUntil,
          attempts: existing.attempts + 1,
          updatedAt: new Date(),
        })
        .where(and(turnOwner(tid, uid), eq(turns.id, existing.id)));
      turnId = existing.id;
    } else {
      const [turn] = await tx
        .insert(turns)
        .values({
          tenantId: tid,
          userId: uid,
          conversationId: chatId,
          requestId: input.requestId,
          question,
          context,
          leaseId,
          leaseUntil,
        })
        .returning({ id: turns.id });
      turnId = turn.id;
    }
    await tx
      .update(chats)
      .set({ updatedAt: new Date() })
      .where(and(owner(tid, uid), eq(chats.id, chatId)));
    return { cached: false as const, conversationId: chatId, turnId, leaseId };
  });
}
export async function recordAssistantUsage(
  tid: string,
  uid: string,
  turnId: string,
  leaseId: string,
  usage: { inputTokens: number; outputTokens: number; costUsd: number | null },
) {
  for (const n of [usage.inputTokens, usage.outputTokens])
    if (!Number.isSafeInteger(n) || n < 0)
      throw new Error("Geçersiz kullanım bilgisi.");
  if (
    usage.costUsd !== null &&
    (!Number.isFinite(usage.costUsd) || usage.costUsd < 0)
  )
    throw new Error("Geçersiz maliyet.");
  await withTenant(tid, async (tx) => {
    const [row] = await tx
      .update(turns)
      .set({
        inputTokens: sql`${turns.inputTokens}+${usage.inputTokens}`,
        outputTokens: sql`${turns.outputTokens}+${usage.outputTokens}`,
        costUsd: sql`${turns.costUsd}+${usage.costUsd ?? 0}`,
        costKnown: sql`${turns.costKnown} AND ${usage.costUsd !== null}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          turnOwner(tid, uid),
          eq(turns.id, turnId),
          eq(turns.leaseId, leaseId),
          eq(turns.status, "running"),
          sql`${turns.leaseUntil}>now()`,
        ),
      )
      .returning({ id: turns.id });
    if (!row) throw new Error("Sohbet isteğinin süresi doldu.");
  });
}
export async function finishAssistantTurn(
  tid: string,
  uid: string,
  turnId: string,
  leaseId: string,
  result: {
    answer: string;
    sources: AssistantSource[];
    observedAt: string | null;
    error?: boolean;
  },
) {
  return withTenant(tid, async (tx) => {
    const [turn] = await tx
      .update(turns)
      .set({
        answer: result.answer,
        sources: result.sources,
        observedAt: result.observedAt ? new Date(result.observedAt) : null,
        status: result.error ? "error" : "completed",
        updatedAt: new Date(),
      })
      .where(
        and(
          turnOwner(tid, uid),
          eq(turns.id, turnId),
          eq(turns.leaseId, leaseId),
          eq(turns.status, "running"),
          sql`${turns.leaseUntil}>now()`,
        ),
      )
      .returning({ conversationId: turns.conversationId });
    if (!turn) throw new Error("Sohbet isteğinin süresi doldu.");
    await tx
      .update(chats)
      .set({ updatedAt: new Date() })
      .where(and(owner(tid, uid), eq(chats.id, turn.conversationId)));
  });
}
