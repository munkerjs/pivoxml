// Pinterest API v5 (OAuth + pano listesi + pin). Görsel yalnız kendi stok görselimiz; Amazon görseli pinlenmez, bağlantı sitedeki yazıya gider. Göreli import (worker).
import {
  getSocialAppCredentials, getSocialAccountTokens, updateSocialAccountTokens, setSocialAccountError, findSocialPost, saveSocialPost,
} from "@velocity/db";

const API = "https://api.pinterest.com/v5";
export const PINTEREST_AUTH = "https://www.pinterest.com/oauth/";
export const PINTEREST_SCOPES = "boards:read,boards:write,pins:read,pins:write,user_accounts:read";
export interface PinterestTokens { accessToken: string; refreshToken: string | null; expiresAt: Date | null }

const basic = (c: { clientId: string; clientSecret: string }) => `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64")}`;

async function tokenRequest(creds: { clientId: string; clientSecret: string }, form: Record<string, string>): Promise<PinterestTokens> {
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST", headers: { Authorization: basic(creds), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form), signal: AbortSignal.timeout(30_000),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; message?: string };
  if (!res.ok || !j.access_token) throw new Error(`Pinterest bağlantısı kurulamadı: ${j.message ?? res.status}`);
  return { accessToken: j.access_token, refreshToken: j.refresh_token ?? null, expiresAt: j.expires_in ? new Date(Date.now() + j.expires_in * 1000) : null };
}

export const exchangePinterestCode = (creds: { clientId: string; clientSecret: string }, code: string, redirectUri: string) =>
  tokenRequest(creds, { grant_type: "authorization_code", code, redirect_uri: redirectUri });

async function call<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(30_000) });
  const j = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (!res.ok) throw new Error(`Pinterest: ${j.message ?? `HTTP ${res.status}`}`);
  return j;
}

export const pinterestUser = (token: string) => call<{ username: string; id?: string }>(token, "/user_account");

/** Geçerli erişim anahtarı; bitmesine 1 saatten az kaldıysa yeniler. */
async function validToken(tenantId: string, accountId: string): Promise<string> {
  const t = await getSocialAccountTokens(tenantId, accountId);
  if (!t) throw new Error("Pinterest hesabı bulunamadı.");
  if (!t.expiresAt || t.expiresAt.getTime() - Date.now() > 3600_000 || !t.refreshToken) return t.accessToken;
  const creds = await getSocialAppCredentials(tenantId, "pinterest");
  if (!creds) throw new Error("Pinterest uygulama bilgileri eksik.");
  const fresh = await tokenRequest(creds, { grant_type: "refresh_token", refresh_token: t.refreshToken });
  await updateSocialAccountTokens(tenantId, accountId, fresh);
  return fresh.accessToken;
}

export async function listPinterestBoards(tenantId: string, accountId: string): Promise<{ id: string; name: string }[]> {
  const token = await validToken(tenantId, accountId);
  const out: { id: string; name: string }[] = [];
  let bookmark = "";
  for (let page = 0; page < 5; page++) {
    const j = await call<{ items?: { id: string; name: string }[]; bookmark?: string | null }>(token, `/boards?page_size=100${bookmark ? `&bookmark=${encodeURIComponent(bookmark)}` : ""}`);
    out.push(...(j.items ?? []).map((b) => ({ id: b.id, name: b.name })));
    if (!j.bookmark) break;
    bookmark = j.bookmark;
  }
  return out;
}

/** Herkese açık yeni pano. Yalnız açar; mevcut pano ve pinler değiştirilmez, silinmez. */
export async function createPinterestBoard(tenantId: string, accountId: string, input: { name: string; description: string }): Promise<{ id: string; name: string }> {
  const b = await call<{ id: string; name: string }>(await validToken(tenantId, accountId), "/boards", {
    method: "POST", body: JSON.stringify({ name: input.name.slice(0, 50), description: input.description.slice(0, 500), privacy: "PUBLIC" }),
  });
  return { id: b.id, name: b.name };
}

/** Aynı yazı aynı hesaba ikinci kez pinlenmez. */
export async function pinArticle(tenantId: string, input: { accountId: string; boardId: string; articleId: string; title: string; description: string; link: string; imageUrl: string; alt: string }): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const prev = await findSocialPost(tenantId, input.accountId, input.articleId);
  if (prev?.status === "published") return { ok: true, skipped: true };
  const title = input.title.slice(0, 100);
  try {
    const pin = await call<{ id: string }>(await validToken(tenantId, input.accountId), "/pins", {
      method: "POST",
      body: JSON.stringify({ board_id: input.boardId, title, description: input.description.slice(0, 500), link: input.link, alt_text: input.alt.slice(0, 500), media_source: { source_type: "image_url", url: input.imageUrl } }),
    });
    await saveSocialPost(tenantId, { accountId: input.accountId, sourceId: input.articleId, externalId: pin.id, title, link: input.link, status: "published", lastError: null });
    return { ok: true };
  } catch (e) {
    const error = (e as Error).message;
    await saveSocialPost(tenantId, { accountId: input.accountId, sourceId: input.articleId, externalId: null, title, link: input.link, status: "error", lastError: error }).catch(() => {});
    await setSocialAccountError(tenantId, input.accountId, error).catch(() => {});
    return { ok: false, error };
  }
}
