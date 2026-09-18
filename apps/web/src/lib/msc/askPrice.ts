import type { ChannelCredentials } from "@velocity/db";
import { vstRequest } from "../woo/client";

/** Bayrak gönderimini desteklenmeyen sitede başarılı sayma. Başarı kısa süre önbelleklenir. */
const checked = new Map<string, number>();
export async function requireAskPriceSupport(tenantId: string, channelId: string, credentials: ChannelCredentials): Promise<void> {
  const key = `${tenantId}:${channelId}`;
  if ((checked.get(key) ?? 0) > Date.now()) return;
  const response = await vstRequest(credentials, "/status");
  const status = response.ok ? await response.json().catch(() => null) : null;
  if (status?.ask_price_when_out_of_stock !== true) throw new Error("Fiyat Sorunuz uygulanamadı: sitede Velocity Storefront 0.53.0 veya üzerini yükleyin.");
  checked.set(key, Date.now() + 60_000);
}
