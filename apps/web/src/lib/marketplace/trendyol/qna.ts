// Trendyol müşteri soruları (resmi QnA API) — listele + cevap gönder. Saf eşleme/doğrulama + ağ çağrıları.
// Cevap YALNIZ kullanıcı "Gönder" deyince gider (panel otomatik cevap yazmaz). DİKKAT: relative import.
import type { ChannelCredentials } from "@velocity/db";
import { tyError, tyRequest, tySellerId } from "./client";

export type TyQuestionStatus = "WAITING_FOR_ANSWER" | "WAITING_FOR_APPROVE" | "ANSWERED" | "REPORTED" | "REJECTED";
export interface TyQuestion {
  id: string; text: string; userName: string | null; createdAt: string | null; status: string;
  productName: string; productMainId: string | null; image: string | null; url: string | null;
  answer: string | null; answeredAt: string | null; rejectedReason: string | null;
}

const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const date = (v: unknown): string | null => { const n = Number(v); return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : null; };

export function mapTrendyolQuestion(q: any): TyQuestion {
  return {
    id: String(q?.id ?? ""), text: String(q?.text ?? ""), userName: q?.showUserName === false ? null : str(q?.userName),
    createdAt: date(q?.creationDate), status: String(q?.status ?? ""),
    productName: String(q?.productName ?? ""), productMainId: str(q?.productMainId), image: str(q?.imageUrl), url: str(q?.webUrl),
    answer: str(q?.answer?.text), answeredAt: date(q?.answer?.creationDate),
    rejectedReason: str(q?.rejectedAnswer?.reason) ?? str(q?.rejectedAnswer?.text),
  };
}

/** Trendyol kuralı: cevap 10–2000 karakter; telefon, e-posta, web adresi, başka mağazaya yönlendirme YASAK. Sorun varsa açıklama döner. */
export function checkAnswer(text: string): string | null {
  const t = text.trim();
  if (t.length < 10) return "Cevap en az 10 karakter olmalı.";
  if (t.length > 2000) return "Cevap en çok 2000 karakter olabilir.";
  if (/(\+?90[\s-]?)?0?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/.test(t)) return "Cevapta telefon numarası olamaz (Trendyol kuralı).";
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t)) return "Cevapta e-posta adresi olamaz (Trendyol kuralı).";
  if (/(https?:\/\/|www\.)|\b[\w-]+\.(com|net|org|com\.tr|tr)\b/i.test(t)) return "Cevapta web adresi olamaz (Trendyol kuralı).";
  return null;
}

/** Son 14 günün soruları (Trendyol tarih aralığı en çok 2 hafta). */
export async function fetchTrendyolQuestions(c: ChannelCredentials, o: { status?: TyQuestionStatus; page?: number; size?: number }): Promise<{ items: TyQuestion[]; total: number }> {
  const end = Date.now(), start = end - 14 * 86_400_000 + 60_000;
  const sp = new URLSearchParams({ page: String(o.page ?? 0), size: String(o.size ?? 50), startDate: String(start), endDate: String(end), orderByField: "CreatedDate", orderByDirection: "DESC" });
  if (o.status) sp.set("status", o.status);
  const sid = tySellerId(c);
  sp.set("supplierId", sid);
  const res = await tyRequest(c, `/qna/sellers/${sid}/questions/filter?${sp}`);
  if (!res.ok) throw new Error(await tyError(res));
  const j = (await res.json()) as { content?: any[]; totalElements?: number };
  const items = (j.content ?? []).map(mapTrendyolQuestion);
  return { items, total: Number(j.totalElements ?? items.length) };
}

export async function answerTrendyolQuestion(c: ChannelCredentials, questionId: string, text: string): Promise<void> {
  const res = await tyRequest(c, `/qna/sellers/${tySellerId(c)}/questions/${encodeURIComponent(questionId)}/answers`, { method: "POST", body: JSON.stringify({ text: text.trim() }) });
  if (!res.ok) throw new Error(await tyError(res));
}

/** Yapay zekâ taslağı için istem (SAF). Uydurma bilgi yasak; bilinmiyorsa dürüstçe söyle. */
export function qnaPrompt(q: Pick<TyQuestion, "text" | "productName">, product: { name?: string | null; brand?: string | null; description?: string | null; specs?: string | null; stock?: number | null; deliveryDays?: number | null } | null): { system: string; user: string } {
  const system = [
    "Bir Trendyol satıcısının müşteri sorularına Türkçe, kibar ve kısa (1-4 cümle) cevap taslağı yazıyorsun.",
    "YALNIZ verilen ürün bilgisine dayan; bilgi yoksa uydurma — 'ürün sayfasındaki açıklamada belirtildiği gibi' gibi kaçamak da yapma, bilmediğini açıkça söyleyip ürün özelliklerine bakmasını öner.",
    "Telefon, e-posta, web adresi, başka mağaza ya da site adı YAZMA (Trendyol kuralı). Fiyat pazarlığı, indirim sözü, kesin teslim tarihi verme.",
    "Selamlama ile başla ('Merhaba,'), sonda 'İyi alışverişler dileriz.' gibi kısa kapanış. Sadece cevap metnini yaz.",
  ].join("\n");
  const lines = [`Soru: ${q.text}`, `Trendyol'daki ürün adı: ${q.productName}`];
  if (product) {
    if (product.name) lines.push(`Panel ürün adı: ${product.name}`);
    if (product.brand) lines.push(`Marka: ${product.brand}`);
    if (product.specs) lines.push(`Özellikler: ${product.specs.slice(0, 1500)}`);
    if (product.description) lines.push(`Açıklama: ${product.description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 2500)}`);
    if (product.stock != null) lines.push(`Stok durumu: ${product.stock > 0 ? "stokta var" : "şu an stokta yok"}`);
  }
  return { system, user: lines.join("\n") };
}
