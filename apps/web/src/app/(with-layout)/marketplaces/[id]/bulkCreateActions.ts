"use server";
// Toplu ürün açma: pazaryerinde olmayan panel kartlarını listeler (gönderim kart kart publishToMarketplace ile).
import { getChannel, listMpCreateCandidates, type MpCreateCandidate } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

export type { MpCreateCandidate };

export async function listCreateCandidatesAction(channelId: string, f: { q?: string; inStock?: boolean }): Promise<{ ok: boolean; error?: string; rows?: MpCreateCandidate[]; total?: number }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  const ch = await getChannel(tid, channelId);
  if (!ch) return { ok: false, error: "Pazaryeri bulunamadı." };
  try { return { ok: true, ...(await listMpCreateCandidates(tid, channelId, { q: f.q, inStock: f.inStock, limit: 500 })) }; }
  catch (e) { return { ok: false, error: `Liste alınamadı: ${(e as Error).message}` }; }
}
