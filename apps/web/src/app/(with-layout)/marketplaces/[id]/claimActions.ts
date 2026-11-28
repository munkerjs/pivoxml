"use server";
// Trendyol iade talepleri: canlı liste + onay/ret (yalnız kullanıcı onayıyla). Her işlem Gönderim Geçmişi'ne yazılır.
import { getChannel, getChannelCredentials, insertSyncLogs } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { approveTrendyolClaim, fetchTrendyolClaimReasons, fetchTrendyolClaims, rejectTrendyolClaim, type TyClaim, type TyClaimStatus } from "@/lib/marketplace/trendyol/claims";

export type { TyClaim, TyClaimStatus };

async function ty(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const ch = await getChannel(tid, channelId);
  if (!ch || ch.type !== "trendyol") return null;
  const c = await getChannelCredentials(tid, channelId);
  return c ? { tid, c } : null;
}

export async function listClaimsAction(channelId: string, status: TyClaimStatus | "", page = 0): Promise<{ ok: boolean; error?: string; items?: TyClaim[]; total?: number }> {
  const m = await ty(channelId);
  if (!m) return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  try { return { ok: true, ...(await fetchTrendyolClaims(m.c, { status: status || undefined, page, size: 50 })) }; }
  catch (e) { return { ok: false, error: `İade talepleri alınamadı: ${(e as Error).message}` }; }
}

export async function claimReasonsAction(channelId: string): Promise<{ ok: boolean; error?: string; reasons?: { id: number; name: string }[] }> {
  const m = await ty(channelId);
  if (!m) return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  try { return { ok: true, reasons: await fetchTrendyolClaimReasons(m.c) }; }
  catch (e) { return { ok: false, error: `Ret sebepleri alınamadı: ${(e as Error).message}` }; }
}

export async function approveClaimAction(channelId: string, claimId: string, orderNumber: string, itemIds: string[]): Promise<{ ok: boolean; error?: string }> {
  const m = await ty(channelId);
  if (!m) return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  if (!itemIds.length) return { ok: false, error: "Onaylanacak kalem yok." };
  try {
    await approveTrendyolClaim(m.c, claimId, itemIds);
    await insertSyncLogs(m.tid, [{ channelId, sku: `iade-${orderNumber}`, action: "claim", source: "manual", note: `İade onaylandı (${itemIds.length} kalem) · sipariş ${orderNumber}` }]).catch(() => {});
    return { ok: true };
  } catch (e) { return { ok: false, error: `Trendyol onayı kabul etmedi: ${(e as Error).message}` }; }
}

export async function rejectClaimAction(channelId: string, claimId: string, orderNumber: string, itemIds: string[], reasonId: number, reasonName: string, description: string): Promise<{ ok: boolean; error?: string }> {
  const m = await ty(channelId);
  if (!m) return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  const desc = description.trim();
  if (!itemIds.length) return { ok: false, error: "Reddedilecek kalem yok." };
  if (!(reasonId > 0)) return { ok: false, error: "Ret sebebi seçin." };
  if (desc.length < 10) return { ok: false, error: "Açıklama en az 10 karakter olmalı." };
  try {
    await rejectTrendyolClaim(m.c, claimId, itemIds, reasonId, desc.slice(0, 500));
    await insertSyncLogs(m.tid, [{ channelId, sku: `iade-${orderNumber}`, action: "claim", source: "manual", note: `İade reddedildi (${reasonName}) · sipariş ${orderNumber}` }]).catch(() => {});
    return { ok: true };
  } catch (e) { return { ok: false, error: `Trendyol reddi kabul etmedi: ${(e as Error).message}. Belge/fotoğraf gerektiren sebeplerde reddi Trendyol satıcı panelinden yapın.` }; }
}
