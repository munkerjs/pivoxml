import { sql } from "drizzle-orm";
import { withTenant } from "./client";
import { getTenantLimit } from "./subscriptions";
import { countAiRequestsThisMonth } from "./ai";
import { assistantAiCalls } from "./schema/assistant";

/** Çağrıdan ÖNCE kota ayırır; başarısız ağ isteğinde de rezervasyon geri alınmaz. */
export async function reserveAssistantCall(
  tid: string,
  uid: string,
  turnId: string,
  leaseId: string,
): Promise<string> {
  return withTenant(tid, async (tx) => {
    // SEO ile aynı tenant kilidi: farklı kullanıcılar ve özellikler son kotayı paylaşır.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${"seo-ai-quota:" + tid},0))`,
    );
    const turns = await tx.execute(sql`select t.id from assistant_turns t
      join assistant_conversations c on c.id=t.conversation_id and c.tenant_id=t.tenant_id and c.user_id=t.user_id
      where t.tenant_id=${tid}::uuid and t.user_id=${uid}::uuid and t.id=${turnId}::uuid
        and t.lease_id=${leaseId}::uuid and t.status='running' and t.lease_until>now() and c.deleted_at is null
      for update of t`);
    if (!turns.length) throw new Error("Sohbet isteğinin süresi doldu.");
    const attempts =
      await tx.execute(sql`select count(*)::int as n from assistant_ai_calls
      where tenant_id=${tid}::uuid and user_id=${uid}::uuid and turn_id=${turnId}::uuid and lease_id=${leaseId}::uuid`);
    if (Number(attempts[0]?.n ?? 0) >= 3)
      throw new Error("Bu yanıt için AI çağrı sınırına ulaşıldı.");
    const limit = await getTenantLimit(tid, "maxAiRequestsPerMonth", tx);
    if (limit !== null && (await countAiRequestsThisMonth(tid, tx)) >= limit) {
      throw new Error("Aylık AI istek kotası doldu. Yeni çağrı yapılmadı.");
    }
    const [reserved] = await tx
      .insert(assistantAiCalls)
      .values({ tenantId: tid, userId: uid, turnId, leaseId })
      .returning({ id: assistantAiCalls.id });
    return reserved.id;
  });
}
