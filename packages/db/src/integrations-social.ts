// Google Ads (Anahtar Kelime Planlayıcı) ve sosyal medya hesapları (0198). Sırlar yalnız sunucu içi *Config/*Tokens/*Credentials ile çözülür; *View istemciye güvenlidir.
import { and, desc, eq } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import { encryptSecret, decryptSecret } from "./crypto";

const G = schema.tenantGoogleAds;
const APP = schema.affiliateSocialApps;
const ACC = schema.affiliateSocialAccounts;
const POST = schema.affiliateSocialPosts;
const dec = (v: string | null | undefined) => (v ? decryptSecret(v) : null);

export interface GoogleAdsView { clientId: string; hasSecret: boolean; hasDeveloperToken: boolean; connected: boolean; customerId: string; loginCustomerId: string; lastError: string | null }
export interface GoogleAdsConfig { clientId: string; clientSecret: string; developerToken: string | null; refreshToken: string; customerId: string; loginCustomerId: string | null }

async function googleRow(tenantId: string) {
  return withTenant(tenantId, async (tx) => (await tx.select().from(G).where(eq(G.tenantId, tenantId)).limit(1))[0] ?? null);
}

export async function getGoogleAdsView(tenantId: string): Promise<GoogleAdsView> {
  const r = await googleRow(tenantId);
  return { clientId: r?.clientId ?? "", hasSecret: !!r?.clientSecretEnc, hasDeveloperToken: !!r?.developerTokenEnc, connected: !!r?.refreshTokenEnc, customerId: r?.customerId ?? "", loginCustomerId: r?.loginCustomerId ?? "", lastError: r?.lastError ?? null };
}

/** Tam bağlı değilse null (Otopilot bu durumda Planlayıcı adımını atlar). */
export async function getGoogleAdsConfig(tenantId: string): Promise<GoogleAdsConfig | null> {
  const r = await googleRow(tenantId);
  if (!r?.clientId || !r.clientSecretEnc || !r.refreshTokenEnc || !r.customerId) return null;
  return { clientId: r.clientId, clientSecret: decryptSecret(r.clientSecretEnc), developerToken: dec(r.developerTokenEnc), refreshToken: decryptSecret(r.refreshTokenEnc), customerId: r.customerId, loginCustomerId: r.loginCustomerId || null };
}

export async function getGoogleAdsClient(tenantId: string): Promise<{ clientId: string; clientSecret: string } | null> {
  const r = await googleRow(tenantId);
  return r?.clientId && r.clientSecretEnc ? { clientId: r.clientId, clientSecret: decryptSecret(r.clientSecretEnc) } : null;
}

/** Boş bırakılan gizli alan mevcut değeri korur. */
export async function saveGoogleAdsSettings(tenantId: string, input: { clientId: string; clientSecret?: string; developerToken?: string; customerId: string; loginCustomerId: string }): Promise<void> {
  const set = {
    clientId: input.clientId, customerId: input.customerId, loginCustomerId: input.loginCustomerId, updatedAt: new Date(),
    ...(input.clientSecret ? { clientSecretEnc: encryptSecret(input.clientSecret) } : {}),
    ...(input.developerToken ? { developerTokenEnc: encryptSecret(input.developerToken) } : {}),
  };
  await withTenant(tenantId, (tx) => tx.insert(G).values({ tenantId, ...set }).onConflictDoUpdate({ target: G.tenantId, set }));
}

export async function saveGoogleAdsRefreshToken(tenantId: string, refreshToken: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(G).set({ refreshTokenEnc: encryptSecret(refreshToken), lastError: null, updatedAt: new Date() }).where(eq(G.tenantId, tenantId)));
}
export async function setGoogleAdsError(tenantId: string, error: string | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(G).set({ lastError: error?.slice(0, 500) ?? null }).where(eq(G.tenantId, tenantId)));
}
export async function disconnectGoogleAds(tenantId: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(G).set({ refreshTokenEnc: null, lastError: null, updatedAt: new Date() }).where(eq(G.tenantId, tenantId)));
}

// ── Sosyal medya ────────────────────────────────────────────────────────────

export type SocialPlatform = "pinterest";
export interface SocialAppView { clientId: string; hasSecret: boolean }
export interface SocialAccountView { id: string; platform: string; name: string; lastError: string | null; createdAt: Date }
export type SocialPostRow = typeof POST.$inferSelect & { accountName: string };

async function appRow(tenantId: string, platform: SocialPlatform) {
  return withTenant(tenantId, async (tx) => (await tx.select().from(APP).where(and(eq(APP.tenantId, tenantId), eq(APP.platform, platform))).limit(1))[0] ?? null);
}
export async function getSocialAppView(tenantId: string, platform: SocialPlatform): Promise<SocialAppView> {
  const r = await appRow(tenantId, platform);
  return { clientId: r?.clientId ?? "", hasSecret: !!r?.clientSecretEnc };
}
export async function getSocialAppCredentials(tenantId: string, platform: SocialPlatform): Promise<{ clientId: string; clientSecret: string } | null> {
  const r = await appRow(tenantId, platform);
  return r?.clientId && r.clientSecretEnc ? { clientId: r.clientId, clientSecret: decryptSecret(r.clientSecretEnc) } : null;
}
export async function saveSocialApp(tenantId: string, platform: SocialPlatform, input: { clientId: string; clientSecret?: string }): Promise<void> {
  const set = { clientId: input.clientId, updatedAt: new Date(), ...(input.clientSecret ? { clientSecretEnc: encryptSecret(input.clientSecret) } : {}) };
  await withTenant(tenantId, (tx) => tx.insert(APP).values({ tenantId, platform, ...set }).onConflictDoUpdate({ target: [APP.tenantId, APP.platform], set }));
}

export async function upsertSocialAccount(tenantId: string, input: { platform: SocialPlatform; externalId: string; name: string; accessToken: string; refreshToken: string | null; expiresAt: Date | null }): Promise<void> {
  const set = { name: input.name, accessTokenEnc: encryptSecret(input.accessToken), refreshTokenEnc: input.refreshToken ? encryptSecret(input.refreshToken) : null, tokenExpiresAt: input.expiresAt, lastError: null, updatedAt: new Date() };
  await withTenant(tenantId, (tx) => tx.insert(ACC).values({ tenantId, platform: input.platform, externalId: input.externalId, ...set }).onConflictDoUpdate({ target: [ACC.tenantId, ACC.platform, ACC.externalId], set }));
}
export async function listSocialAccounts(tenantId: string): Promise<SocialAccountView[]> {
  return withTenant(tenantId, (tx) => tx.select({ id: ACC.id, platform: ACC.platform, name: ACC.name, lastError: ACC.lastError, createdAt: ACC.createdAt }).from(ACC).orderBy(ACC.createdAt));
}
export async function getSocialAccountTokens(tenantId: string, id: string): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: Date | null } | null> {
  const r = await withTenant(tenantId, async (tx) => (await tx.select().from(ACC).where(eq(ACC.id, id)).limit(1))[0] ?? null);
  return r ? { accessToken: decryptSecret(r.accessTokenEnc), refreshToken: dec(r.refreshTokenEnc), expiresAt: r.tokenExpiresAt } : null;
}
export async function updateSocialAccountTokens(tenantId: string, id: string, input: { accessToken: string; refreshToken?: string | null; expiresAt: Date | null }): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(ACC).set({
    accessTokenEnc: encryptSecret(input.accessToken), ...(input.refreshToken ? { refreshTokenEnc: encryptSecret(input.refreshToken) } : {}), tokenExpiresAt: input.expiresAt, lastError: null, updatedAt: new Date(),
  }).where(eq(ACC.id, id)));
}
export async function setSocialAccountError(tenantId: string, id: string, error: string | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(ACC).set({ lastError: error?.slice(0, 500) ?? null }).where(eq(ACC.id, id)));
}
export async function deleteSocialAccount(tenantId: string, id: string): Promise<void> {
  await withTenant(tenantId, (tx) => tx.delete(ACC).where(eq(ACC.id, id)));
}

export async function findSocialPost(tenantId: string, accountId: string, sourceId: string) {
  return withTenant(tenantId, async (tx) => (await tx.select().from(POST).where(and(eq(POST.accountId, accountId), eq(POST.sourceId, sourceId))).limit(1))[0] ?? null);
}
export async function saveSocialPost(tenantId: string, input: { accountId: string; sourceId: string; externalId: string | null; title: string; link: string; status: "published" | "error"; lastError: string | null }): Promise<void> {
  const set = { externalId: input.externalId, title: input.title, link: input.link, status: input.status, lastError: input.lastError?.slice(0, 500) ?? null, updatedAt: new Date() };
  await withTenant(tenantId, (tx) => tx.insert(POST).values({ tenantId, accountId: input.accountId, sourceId: input.sourceId, ...set }).onConflictDoUpdate({ target: [POST.accountId, POST.sourceId], set }));
}
export async function listSocialPosts(tenantId: string, limit = 200): Promise<SocialPostRow[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.select({ p: POST, accountName: ACC.name }).from(POST).innerJoin(ACC, eq(ACC.id, POST.accountId)).orderBy(desc(POST.createdAt)).limit(limit);
    return rows.map((r) => ({ ...r.p, accountName: r.accountName }));
  });
}
