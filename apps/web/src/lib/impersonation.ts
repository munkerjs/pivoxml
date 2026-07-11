// Müşteri yerine giriş: kısa ömürlü, HMAC imzalı tek kullanımlık token.
// Admin, müşteri detayından token üretir; "impersonate" credentials sağlayıcısı doğrular.
import { createHmac, timingSafeEqual } from "crypto";

const TTL_MS = 60_000; // 1 dk — üretilir üretilmez kullanılır

function secret(): string {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET tanımlı değil");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

/** token = base64url(userId|adminEmail|exp) + "." + hmac */
export function mintImpersonationToken(userId: string, adminEmail: string): string {
  const payload = Buffer.from(`${userId}|${adminEmail}|${Date.now() + TTL_MS}`).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyImpersonationToken(token: string): { userId: string; adminEmail: string } | null {
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = sign(payload);
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const [userId, adminEmail, expStr] = Buffer.from(payload, "base64url").toString().split("|");
  if (!userId || !adminEmail || Date.now() > Number(expStr)) return null;
  return { userId, adminEmail };
}
