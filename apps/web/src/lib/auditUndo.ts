// Değişiklik Geçmişi > Geri al: bir audit kaydının değişikliklerini kartın ŞU ANKİ haline göre geri alma planı (saf).
// Kural: alan kayıttan sonra başka biri/feed tarafından değiştirildiyse (şu anki değer ≠ kayıttaki "yeni" değer)
// o alan ATLANIR — üstüne yazmayız. Ham değer (fromRaw) yoksa yalnız görünen metinden kesin geri çevrilebilen alanlar.
import type { AuditChange, MscInput, MscRow } from "@velocity/db";
import { auditFmt, auditSame } from "./auditMsc";

const TEXT = new Set(["name", "sku", "barcode", "modelNo", "brand", "category", "shortDescription", "longDescription",
  "listPrice", "discount1", "discount2", "discount3", "discount4", "discount5", "supplierMargin", "marginValue", "vatRate",
  "unit", "weight", "en", "boy", "yukseklik", "extraShipping", "metaTitle", "metaDescription", "sefUrl"]);
/** Boş bırakılamayan metin alanları (geri dönüş değeri boşsa atlanır). */
const REQUIRED_TEXT = new Set(["name", "costCurrency", "fxRate"]);
const INT = new Set(["stock", "minStock", "maxStock", "orderIncrement", "deliveryDays"]);
const REQUIRED_INT = new Set(["stock", "orderIncrement"]);
const BOOL = new Set(["published", "freeShipping", "askPriceWhenOutOfStock"]);
/** Yalnız ham değerle geri alınabilen (görünen metin özet: "3 görsel", virgüllü liste…). */
const RAW_ONLY = new Set(["images", "videos", "metaKeywords", "customValues"]);
const MARGIN_TYPE_BACK: Record<string, string> = { "Sabit Tutar": "fixed", "Yüzde (%)": "percent", "Çarpan": "multiplier" };

export interface UndoPlan { patch: Partial<MscInput>; applied: string[]; skipped: { label: string; reason: string }[] }

const truncated = (s: string | null) => !!s && s.length >= 118 && s.endsWith("…");

/** Görünen metinden ("from") ham değere dönüş. undefined = çevrilemez. */
function fromText(field: string, v: string | null): unknown {
  if (field === "costCurrency" || field === "fxRate" || TEXT.has(field)) return truncated(v) ? undefined : v;
  if (INT.has(field)) { if (v == null) return null; const n = Number(v); return Number.isInteger(n) ? n : undefined; }
  if (field === "published") return v === "Yayında" ? true : v === "Taslak" ? false : undefined;
  if (BOOL.has(field)) return v === "true" ? true : v === "false" || v == null ? false : undefined;
  if (field === "marginType") return v ? MARGIN_TYPE_BACK[v] ?? undefined : undefined;
  return undefined;
}

const supported = (f: string) => TEXT.has(f) || INT.has(f) || BOOL.has(f) || RAW_ONLY.has(f) || f === "marginType" || f === "costCurrency" || f === "fxRate";

export function planMscUndo(changes: AuditChange[], current: MscRow): UndoPlan {
  const plan: UndoPlan = { patch: {}, applied: [], skipped: [] };
  const cur = current as unknown as Record<string, unknown>;
  let locks: Set<string> | null = null;
  for (const c of changes) {
    if (c.field.startsWith("lock:")) {
      const f = c.field.slice(5);
      locks ??= new Set(current.lockedFields ?? []);
      const lockedThen = c.to === "KİLİTLENDİ";
      if (locks.has(f) !== lockedThen) { plan.skipped.push({ label: c.label, reason: "kilit durumu sonradan değişmiş" }); continue; }
      if (lockedThen) locks.delete(f); else locks.add(f);
      plan.applied.push(c.label);
      continue;
    }
    if (!supported(c.field)) { plan.skipped.push({ label: c.label, reason: "bu alan geri alınamaz" }); continue; }
    const hasRaw = Object.prototype.hasOwnProperty.call(c, "fromRaw");
    // Sonradan değişmiş mi? Ham "yeni" değer varsa onunla, yoksa görünen metinle kıyas.
    const now = cur[c.field];
    const unchanged = Object.prototype.hasOwnProperty.call(c, "toRaw") ? auditSame(c.field, now, c.toRaw) : auditFmt(c.field, now) === c.to;
    if (!unchanged) { plan.skipped.push({ label: c.label, reason: "alan sonradan değişmiş" }); continue; }
    const back = hasRaw ? c.fromRaw : RAW_ONLY.has(c.field) ? undefined : fromText(c.field, c.from);
    if (back === undefined) { plan.skipped.push({ label: c.label, reason: "eski değer tam kaydedilmemiş" }); continue; }
    if ((back == null || back === "") && (REQUIRED_TEXT.has(c.field) || REQUIRED_INT.has(c.field))) {
      plan.skipped.push({ label: c.label, reason: "eski değer boş" }); continue;
    }
    (plan.patch as Record<string, unknown>)[c.field] = back === "" ? null : back;
    plan.applied.push(c.label);
  }
  if (locks) plan.patch.lockedFields = [...locks];
  return plan;
}

/** msc.manual-stock kaydı: alan "manualStock:<kanalId>" → { channelId, from } (şu anki değer "to"ya eşitse). */
export function planManualStockUndo(c: AuditChange, currentQty: number | null): { channelId: string; qty: number } | { reason: string } {
  const channelId = c.field.startsWith("manualStock:") ? c.field.slice("manualStock:".length) : "";
  if (!channelId) return { reason: "bu alan geri alınamaz" };
  const from = Number(c.from ?? 0), to = Number(c.to ?? 0);
  if (!Number.isInteger(from) || from < 0) return { reason: "eski değer okunamadı" };
  if (currentQty == null || currentQty !== to) return { reason: "alan sonradan değişmiş" };
  return { channelId, qty: from };
}

/** Ad Yazım Önerileri / XML ad yazımı kaydı geri alınırsa ad KİLİTLENİR: yoksa XML turu kural/sözlükle adı yine düzeltirdi. */
export function lockNameForNameCaseUndo(plan: UndoPlan, source: string | null | undefined, current: MscRow): UndoPlan {
  if (source !== "name-case" || plan.patch.name === undefined) return plan;
  const locks = new Set(plan.patch.lockedFields ?? current.lockedFields ?? []);
  if (!locks.has("name")) { locks.add("name"); plan.applied.push("Ürün Adı kilidi"); }
  plan.patch.lockedFields = [...locks];
  return plan;
}
