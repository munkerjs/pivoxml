// Google PageSpeed Insights API anahtarı (0218). Şifreli; istemciye ASLA dönmez (yalnız son 4 hane).
import { eq } from "drizzle-orm";
import { withTenant } from "./client";
import { encryptSecret, decryptSecret } from "./crypto";
import { tenantPagespeed } from "./schema/serp";

export interface PagespeedView { keySet: boolean; keyLast4: string | null; lastError: string | null }

export async function getPagespeedView(tid: string): Promise<PagespeedView> {
  return withTenant(tid, async (tx) => {
    const [r] = await tx.select().from(tenantPagespeed).where(eq(tenantPagespeed.tenantId, tid)).limit(1);
    let last4: string | null = null;
    if (r?.apiKeyEnc) { try { last4 = decryptSecret(r.apiKeyEnc).slice(-4); } catch { last4 = "????"; } }
    return { keySet: !!r?.apiKeyEnc, keyLast4: last4, lastError: r?.lastError ?? null };
  });
}

/** apiKey "" / null = sil. */
export async function savePagespeedKey(tid: string, apiKey: string | null): Promise<void> {
  const set = { apiKeyEnc: apiKey ? encryptSecret(apiKey) : null, lastError: null, updatedAt: new Date() };
  await withTenant(tid, (tx) => tx.insert(tenantPagespeed).values({ tenantId: tid, ...set }).onConflictDoUpdate({ target: tenantPagespeed.tenantId, set }));
}

/** Sunucu içi: çözülmüş anahtar ya da null. */
export async function getPagespeedKey(tid: string): Promise<string | null> {
  return withTenant(tid, async (tx) => {
    const [r] = await tx.select().from(tenantPagespeed).where(eq(tenantPagespeed.tenantId, tid)).limit(1);
    if (!r?.apiKeyEnc) return null;
    try { return decryptSecret(r.apiKeyEnc); } catch { return null; }
  });
}

export async function setPagespeedError(tid: string, msg: string | null): Promise<void> {
  await withTenant(tid, (tx) => tx.update(tenantPagespeed).set({ lastError: msg?.slice(0, 500) ?? null, updatedAt: new Date() }).where(eq(tenantPagespeed.tenantId, tid)));
}
