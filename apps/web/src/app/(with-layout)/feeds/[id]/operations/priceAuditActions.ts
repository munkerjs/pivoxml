"use server";
import {
  auditFeedPrices, setFeedFormatByCurrency, setProductNumberFormat, reparseFeedPrices,
  type FeedPriceAudit, type NumberFormat,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

const asFmt = (v: string): NumberFormat => (v === "comma" || v === "dot" || v === "auto" ? v : "auto");

/** Feed'in fiyatlarını denetle: para birimi başına biçim analizi + şüpheli ürün listesi. */
export async function getPriceAudit(feedId: string): Promise<{ ok: boolean; audit?: FeedPriceAudit; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!feedId) return { ok: false, error: "Feed yok." };
  try { return { ok: true, audit: await auditFeedPrices(tid, feedId) }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Para birimi bazlı sayı biçimi override ayarla (auto → override'ı kaldır). */
export async function applyCurrencyFormat(feedId: string, normalizedCurrency: string, format: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try { await setFeedFormatByCurrency(tid, feedId, normalizedCurrency, asFmt(format)); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Ürün-bazlı sayı biçimi override (format="" → override kaldır). */
export async function applyProductFormat(feedId: string, productIds: string[], format: string): Promise<{ ok: boolean; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (!productIds.length) return { ok: false, error: "Ürün seçilmedi." };
  const fmt = format === "" ? null : asFmt(format);
  try { await setProductNumberFormat(tid, feedId, productIds, fmt); return { ok: true }; }
  catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** price_raw'dan fiyatları yeniden hesapla (feed'i baştan indirmeden) + MSC'lere yay. */
export async function runReparse(feedId: string): Promise<{ ok: boolean; scanned?: number; updated?: number; noRaw?: number; invalidVat?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  try {
    const r = await reparseFeedPrices(tid, feedId);
    return { ok: true, scanned: r.scanned, updated: r.updated, noRaw: r.noRaw, invalidVat: r.invalidVat };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
