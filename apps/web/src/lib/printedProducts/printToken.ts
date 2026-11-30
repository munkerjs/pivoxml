// Baskı dosyası indirme belirteci (HMAC, süreli). Yalnız sunucu (node:crypto) — istemciye ALMA.
import { createHmac, timingSafeEqual } from "node:crypto";

const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(`print-file:${payload}`).digest("base64url").slice(0, 27);

/** İmzalı indirme belirteci: <tenant hex 32><dosya id 32>.<bitiş unix sn>.<imza>. */
export function signPrintToken(tenantId: string, fileId: string, expiresAt: number, secret: string): string {
  const t = tenantId.replace(/-/g, "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(t) || !/^[0-9a-f]{32}$/.test(fileId)) throw new Error("Geçersiz kimlik");
  const payload = `${t}${fileId}.${Math.floor(expiresAt)}`;
  return `${payload}.${mac(payload, secret)}`;
}

export function verifyPrintToken(token: string, secret: string, now = Date.now() / 1000): { tenantId: string; fileId: string } | null {
  const m = /^([0-9a-f]{32})([0-9a-f]{32})\.(\d{9,11})\.([A-Za-z0-9_-]{27})$/.exec(String(token ?? ""));
  if (!m) return null;
  const a = Buffer.from(m[4]);
  const b = Buffer.from(mac(`${m[1]}${m[2]}.${m[3]}`, secret));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Number(m[3]) < now) return null;
  const h = m[1];
  return { tenantId: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`, fileId: m[2] };
}

