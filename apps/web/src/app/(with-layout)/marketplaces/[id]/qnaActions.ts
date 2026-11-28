"use server";
// Trendyol müşteri soruları: canlı liste, yapay zekâ taslağı, cevap gönderme (yalnız kullanıcı onayıyla).
import { findMpStoreMscByTitle, getActiveAiConfigForTenant, getChannel, getChannelCredentials, getMasterStockCard, insertSyncLogs } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { generateText } from "@/lib/ai/generate";
import { answerTrendyolQuestion, checkAnswer, fetchTrendyolQuestions, qnaPrompt, type TyQuestion, type TyQuestionStatus } from "@/lib/marketplace/trendyol/qna";

export type { TyQuestion, TyQuestionStatus };

async function ty(channelId: string) {
  const tid = await currentTenantId();
  if (!tid) return null;
  const ch = await getChannel(tid, channelId);
  if (!ch || ch.type !== "trendyol") return null;
  const c = await getChannelCredentials(tid, channelId);
  return c ? { tid, c } : null;
}

export async function listQuestionsAction(channelId: string, status: TyQuestionStatus | "", page = 0): Promise<{ ok: boolean; error?: string; items?: TyQuestion[]; total?: number }> {
  const m = await ty(channelId);
  if (!m) return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  try {
    const r = await fetchTrendyolQuestions(m.c, { status: status || undefined, page, size: 50 });
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: `Sorular alınamadı: ${(e as Error).message}` }; }
}

/** Yapay zekâ ile cevap taslağı (göndermez). Panel kartı bulunursa açıklama/özellik/stok bilgisiyle. */
export async function draftAnswerAction(channelId: string, q: { text: string; productName: string }): Promise<{ ok: boolean; error?: string; text?: string; usedCard?: boolean }> {
  const m = await ty(channelId);
  if (!m) return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  const cfg = await getActiveAiConfigForTenant(m.tid).catch(() => null);
  if (!cfg) return { ok: false, error: "Yapay zekâ ayarı yok — Entegrasyonlar'dan bir AI anahtarı ekleyin." };
  const mscId = await findMpStoreMscByTitle(m.tid, channelId, q.productName).catch(() => null);
  const msc = mscId ? await getMasterStockCard(m.tid, mscId).catch(() => null) : null;
  const p = qnaPrompt(q, msc ? { name: msc.name, brand: msc.brand, description: msc.longDescription || msc.shortDescription, stock: msc.stock } : null);
  try {
    const raw = await generateText(cfg, p.system, p.user, 600, { feature: "mp-qna" });
    const text = raw.trim().replace(/^["“]|["”]$/g, "").slice(0, 2000);
    return { ok: true, text, usedCard: !!msc };
  } catch (e) { return { ok: false, error: (e as Error).message || "Taslak üretilemedi." }; }
}

export async function sendAnswerAction(channelId: string, questionId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const m = await ty(channelId);
  if (!m) return { ok: false, error: "Trendyol bağlantısı bulunamadı." };
  const bad = checkAnswer(text);
  if (bad) return { ok: false, error: bad };
  try {
    await answerTrendyolQuestion(m.c, questionId, text);
    await insertSyncLogs(m.tid, [{ channelId, sku: `soru-${questionId}`, action: "qna", source: "manual", note: `Müşteri sorusu cevaplandı: ${text.slice(0, 120)}` }]).catch(() => {});
    return { ok: true };
  } catch (e) { return { ok: false, error: `Trendyol cevabı kabul etmedi: ${(e as Error).message}` }; }
}
