// OAuth "state" imzası (HMAC AUTH_SECRET): geri dönüşün bu hesap ve bu oturumdan başlatıldığını doğrular. 15 dk geçerli.
import { createHmac, timingSafeEqual } from "node:crypto";

const TTL_MS = 15 * 60_000;
const mac = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("base64url");

export function signOAuthState(tenantId: string, purpose: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ t: tenantId, p: purpose, e: now + TTL_MS })).toString("base64url");
  return `${body}.${mac(body, secret)}`;
}

export function verifyOAuthState(state: string, purpose: string, secret: string, now = Date.now()): string | null {
  const [body, sig] = state.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(mac(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const o = JSON.parse(Buffer.from(body, "base64url").toString()) as { t?: string; p?: string; e?: number };
    return o.p === purpose && typeof o.e === "number" && o.e > now && o.t ? o.t : null;
  } catch { return null; }
}
