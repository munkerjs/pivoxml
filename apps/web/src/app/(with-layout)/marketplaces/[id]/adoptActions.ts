"use server";
// Trendyol Devralma (mağaza aynası üzerinden): panelde kartı olanları bağla, olmayanları kart olarak al.
// Pazaryerine istek ATMAZ — yalnız panel veritabanına yazar.
import { countMpAdoptable, adoptMpStoreAsManual, getChannel, type MpAdoptFilter } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { isMarketplace } from "@/lib/marketplace/registry";

async function ctx(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const ch = await getChannel(tid, channelId);
  return ch && isMarketplace(ch.type) ? tid : null;
}

export async function countMpAdoptableAction(channelId: string, f: MpAdoptFilter): Promise<{ ok: boolean; count?: number; error?: string }> {
  const tid = await ctx(channelId);
  if (!tid) return { ok: false, error: "Pazaryeri bulunamadı." };
  try { return { ok: true, count: await countMpAdoptable(tid, channelId, f) }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Bir parti (100) devralır; istemci kalan 0 olana dek döngüyle çağırır. */
export async function adoptMpBatchAction(channelId: string, f: MpAdoptFilter): Promise<{ ok: boolean; created?: number; remaining?: number; error?: string }> {
  const tid = await ctx(channelId);
  if (!tid) return { ok: false, error: "Pazaryeri bulunamadı." };
  try { return { ok: true, ...(await adoptMpStoreAsManual(tid, channelId, { ...f, limit: 100 })) }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}
