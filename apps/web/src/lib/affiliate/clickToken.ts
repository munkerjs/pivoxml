// Satın alma düğmesi tıklama sayacı: imzalı token (tenant · ürün · site [· teklif]) + bot süzgeci. Saf (secret parametreli; birim testli).
// Token tahmin edilemez/değiştirilemez (HMAC) → oturumsuz uç yalnız gerçek yayınlar için sayar. Kişisel veri (IP) saklanmaz.
// Çok platform (0192): teklif düğmesi 4. kimliği (teklifin ürünü) taşır → tıklama platform/teklif başına ayrışır. Ana ürünün kendi
// düğmesi eski biçimde (3 kimlik) kalır → daha önce sitelere yazılmış adresler geçerliliğini korur.
import { createHmac, timingSafeEqual } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hex = (u: string) => u.replace(/-/g, "").toLowerCase();
const uuid = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(`pa-click:${payload}`).digest("base64url").slice(0, 22);

export interface ClickIds { tenantId: string; productId: string; channelId: string; offerId?: string }

export function clickSecret(): string | null {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || process.env.ENCRYPTION_KEY || null;
}

/** 3 uuid (hex, 96 karakter; teklif = ürünün kendisi) ya da 4 uuid (128) + "." + 22 karakter imza. */
export function signClickToken(ids: ClickIds, secret: string): string {
  const offer = ids.offerId && ids.offerId.toLowerCase() !== ids.productId.toLowerCase() ? ids.offerId : null;
  const all = [ids.tenantId, ids.productId, ids.channelId, ...(offer ? [offer] : [])];
  if (!all.every((x) => UUID.test(x))) throw new Error("Geçersiz kimlik");
  const payload = all.map(hex).join("");
  return `${payload}.${mac(payload, secret)}`;
}

/** Doğrulanmış kimlikler; offerId her zaman dolu (eski biçimde = productId). */
export function verifyClickToken(token: string, secret: string): Required<ClickIds> | null {
  const m = /^([0-9a-f]{96}|[0-9a-f]{128})\.([A-Za-z0-9_-]{22})$/.exec(token ?? "");
  if (!m) return null;
  const a = Buffer.from(m[2]);
  const b = Buffer.from(mac(m[1], secret));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const productId = uuid(m[1].slice(32, 64));
  return {
    tenantId: uuid(m[1].slice(0, 32)), productId, channelId: uuid(m[1].slice(64, 96)),
    offerId: m[1].length === 128 ? uuid(m[1].slice(96, 128)) : productId,
  };
}

/** Tarayıcı olmayan / bot istemciler sayılmaz. */
export function isBotAgent(ua: string | null | undefined): boolean {
  const s = (ua ?? "").trim();
  return !s || /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|python|curl|wget|httpclient|java\/|go-http|axios|node-fetch|monitor|scan/i.test(s);
}

export function deviceOf(ua: string | null | undefined): "m" | "d" {
  return /mobile|android|iphone|ipad|ipod/i.test(ua ?? "") ? "m" : "d";
}
