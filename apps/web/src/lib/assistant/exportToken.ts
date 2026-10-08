// Asistan Excel dışa aktarım bağlantısı: sorgu (filtreler) + tenant + son kullanma, HMAC ile imzalı.
// Sonuç saklanmaz; indirme anında aynı filtrelerle GÜNCEL veri yeniden okunur. İndirme ayrıca oturum + tenant ister.
import { createHmac, timingSafeEqual } from "crypto";
import type { AssistantQuery } from "@velocity/db";

const TTL_MS = 30 * 24 * 60 * 60_000; // 30 gün: sohbet geçmişinden yeniden indirilebilsin
const secret = () => process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "";
const sign = (payload: string) => createHmac("sha256", secret() + ":assistant-export").update(payload).digest("base64url");

/** İmzalı bağlantı belirteci; sır tanımlı değilse null (bağlantı gösterilmez). */
export function signAssistantExport(tenantId: string, query: AssistantQuery, now = Date.now()): string | null {
  if (!secret()) return null;
  const payload = Buffer.from(JSON.stringify({ t: tenantId, q: query, e: now + TTL_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyAssistantExport(token: string, now = Date.now()): { tenantId: string; query: AssistantQuery } | null {
  if (!secret() || typeof token !== "string" || token.length > 8000) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || token.split(".").length !== 2) return null;
  const want = Buffer.from(sign(payload)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const j = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { t?: unknown; q?: unknown; e?: unknown };
    if (typeof j.t !== "string" || typeof j.e !== "number" || j.e < now || !j.q || typeof j.q !== "object") return null;
    return { tenantId: j.t, query: j.q as AssistantQuery };
  } catch {
    return null;
  }
}
