// serper.dev (Google arama sonuçları, resmi ücretli API; 0214). Anahtar şifreli, istemciye ASLA dönmez (yalnız son 4 hane).
// Aylık sayaç İstanbul ayı; kredi ÇEKİMDEN ÖNCE atomik ayrılır (üst sınır aşılmaz), başarısız çekimde geri verilir.
import { and, eq, sql } from "drizzle-orm";
import { withTenant } from "./client";
import { encryptSecret, decryptSecret } from "./crypto";
import { tenantSerpSettings, serpResults } from "./schema/serp";

const istanbulMonth = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7);

export interface SerpView {
  keySet: boolean;
  keyLast4: string | null;
  gl: string;
  hl: string;
  monthlyLimit: number;
  usedThisMonth: number;
  lastError: string | null;
}

export async function getSerpView(tid: string): Promise<SerpView> {
  return withTenant(tid, async (tx) => {
    const [r] = await tx.select().from(tenantSerpSettings).where(eq(tenantSerpSettings.tenantId, tid)).limit(1);
    let last4: string | null = null;
    if (r?.apiKeyEnc) { try { last4 = decryptSecret(r.apiKeyEnc).slice(-4); } catch { last4 = "????"; } }
    return {
      keySet: !!r?.apiKeyEnc,
      keyLast4: last4,
      gl: r?.gl ?? "tr",
      hl: r?.hl ?? "tr",
      monthlyLimit: r?.monthlyLimit ?? 2000,
      usedThisMonth: r && r.usageMonth === istanbulMonth() ? r.usageCount : 0,
      lastError: r?.lastError ?? null,
    };
  });
}

/** apiKey: undefined = değiştirme, "" / null = sil. */
export async function saveSerpSettings(tid: string, input: { apiKey?: string | null; gl?: string; hl?: string; monthlyLimit?: number }): Promise<void> {
  const set: Partial<typeof tenantSerpSettings.$inferInsert> = { updatedAt: new Date() };
  if (input.apiKey !== undefined) { set.apiKeyEnc = input.apiKey ? encryptSecret(input.apiKey) : null; set.lastError = null; }
  if (input.gl !== undefined) set.gl = input.gl;
  if (input.hl !== undefined) set.hl = input.hl;
  if (input.monthlyLimit !== undefined) set.monthlyLimit = input.monthlyLimit;
  await withTenant(tid, (tx) => tx.insert(tenantSerpSettings).values({ tenantId: tid, ...set })
    .onConflictDoUpdate({ target: tenantSerpSettings.tenantId, set }));
}

/** Sunucu içi: çözülmüş anahtar + varsayılan ülke/dil. Anahtar yoksa null. */
export async function getSerpConfig(tid: string): Promise<{ apiKey: string; gl: string; hl: string } | null> {
  return withTenant(tid, async (tx) => {
    const [r] = await tx.select().from(tenantSerpSettings).where(eq(tenantSerpSettings.tenantId, tid)).limit(1);
    if (!r?.apiKeyEnc) return null;
    try { return { apiKey: decryptSecret(r.apiKeyEnc), gl: r.gl, hl: r.hl }; } catch { return null; }
  });
}

export async function setSerpError(tid: string, msg: string | null): Promise<void> {
  await withTenant(tid, (tx) => tx.update(tenantSerpSettings).set({ lastError: msg?.slice(0, 500) ?? null, updatedAt: new Date() }).where(eq(tenantSerpSettings.tenantId, tid)));
}

/** Bu ay için 1 arama hakkı ayırır; üst sınır doluysa false. */
export async function reserveSerpCredit(tid: string): Promise<boolean> {
  const month = istanbulMonth();
  return withTenant(tid, async (tx) => {
    const r = await tx.execute(sql`update tenant_serp_settings
      set usage_count = case when usage_month = ${month} then usage_count + 1 else 1 end, usage_month = ${month}
      where tenant_id = ${tid} and api_key_enc is not null
        and (usage_month <> ${month} or usage_count < monthly_limit) and monthly_limit > 0
      returning usage_count`);
    return ((r as unknown as { rows?: unknown[] }).rows ?? (r as unknown as unknown[])).length > 0;
  });
}

/** Başarısız çekimde ayrılan hakkı geri verir. */
export async function releaseSerpCredit(tid: string): Promise<void> {
  const month = istanbulMonth();
  await withTenant(tid, (tx) => tx.execute(sql`update tenant_serp_settings set usage_count = greatest(usage_count - 1, 0)
    where tenant_id = ${tid} and usage_month = ${month}`));
}

export async function getCachedSerp(tid: string, queryKey: string, gl: string, hl: string, maxAgeDays: number): Promise<{ data: unknown; fetchedAt: string } | null> {
  return withTenant(tid, async (tx) => {
    const [r] = await tx.select({ data: serpResults.data, fetchedAt: serpResults.fetchedAt }).from(serpResults)
      .where(and(eq(serpResults.tenantId, tid), eq(serpResults.queryKey, queryKey), eq(serpResults.gl, gl), eq(serpResults.hl, hl),
        sql`${serpResults.fetchedAt} > now() - make_interval(days => ${maxAgeDays})`)).limit(1);
    return r ? { data: r.data, fetchedAt: r.fetchedAt.toISOString() } : null;
  });
}

export async function saveSerpResult(tid: string, row: { queryKey: string; gl: string; hl: string; query: string; data: unknown }): Promise<void> {
  const now = new Date();
  await withTenant(tid, async (tx) => {
    await tx.insert(serpResults).values({ tenantId: tid, ...row, fetchedAt: now })
      .onConflictDoUpdate({ target: [serpResults.tenantId, serpResults.queryKey, serpResults.gl, serpResults.hl], set: { query: row.query, data: row.data, fetchedAt: now } });
    // 60 günden eski önbelleği temizle (tablo şişmesin).
    await tx.execute(sql`delete from serp_results where tenant_id = ${tid} and fetched_at < now() - interval '60 days'`);
  });
}
