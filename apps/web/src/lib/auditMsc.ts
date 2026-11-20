// MSC değişikliklerini insan-okur audit kayıtlarına çevirir (Değişiklik Geçmişi).
// Kilitli alanlar özel işlenir: "X alanı kilitlendi / kilidi açıldı".
import type { MscRow, MscInput, AuditChange } from "@velocity/db";

const FIELD_LABELS: Record<string, string> = {
  name: "Ürün Adı", sku: "SKU", barcode: "Barkod", modelNo: "Model No", brand: "Marka", category: "Kategori",
  shortDescription: "Kısa Açıklama", longDescription: "Uzun Açıklama", published: "Yayın Durumu",
  listPrice: "Liste Fiyatı", costCurrency: "Maliyet Para Birimi", fxRate: "Kur",
  discount1: "İskonto 1", discount2: "İskonto 2", discount3: "İskonto 3", discount4: "İskonto 4", discount5: "İskonto 5",
  supplierMargin: "Tedarikçi Marjı (%)", marginValue: "Kâr Marjı", marginType: "Marj Tipi", vatRate: "KDV Oranı",
  stock: "Stok", minStock: "Min. Stok", maxStock: "Maks. Stok", orderIncrement: "Sipariş Katı", unit: "Birim",
  weight: "Desi/Ağırlık", en: "En", boy: "Boy", yukseklik: "Yükseklik", extraShipping: "Ek Kargo Ücreti",
  images: "Görseller", videos: "Videolar", metaTitle: "SEO Başlık", metaDescription: "SEO Açıklama", metaKeywords: "SEO Anahtar Kelimeler",
  sefUrl: "SEF URL", customValues: "Özel Alanlar", supplierId: "Tedarikçi",
};

/** Değer özetleme: uzun metin/dizi kısaltılır, boş → "—". */
const MARGIN_TYPE_TR: Record<string, string> = { fixed: "Sabit Tutar", percent: "Yüzde (%)", multiplier: "Çarpan" };

export function auditFmt(field: string, v: unknown): string | null {
  if (v == null || v === "") return null;
  if (field === "published") return v ? "Yayında" : "Taslak";
  if (field === "marginType") return MARGIN_TYPE_TR[String(v)] ?? String(v);
  if (Array.isArray(v)) return field === "images" ? `${v.length} görsel` : field === "videos" ? (v.length ? `${v.length} video` : null) : v.join(", ").slice(0, 120) || null;
  if (typeof v === "object") return "güncellendi";
  const s = String(v);
  return s.length > 120 ? s.slice(0, 117) + "…" : s;
}

/** Sayısal string alanlarda "12.00" ile "12" eşit sayılır (gürültü loglanmasın). */
export function auditSame(field: string, a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const na = a == null || a === "" ? null : Number(a), nb = b == null || b === "" ? null : Number(b);
  if (na != null && nb != null && Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
  return String(a ?? "") === String(b ?? "");
}

/** before satırı ile patch'i karşılaştırır: yalnız GERÇEKTEN değişen alanlar döner. */
export function diffMscPatch(before: MscRow, patch: Partial<MscInput>): AuditChange[] {
  const changes: AuditChange[] = [];
  for (const [field, next] of Object.entries(patch)) {
    if (next === undefined) continue;
    const prev = (before as unknown as Record<string, unknown>)[field];

    // Kilitli alanlar: hangi alan kilitlendi/açıldı tek tek yazılır ("X ürününde Y alanı kilitlendi").
    if (field === "lockedFields") {
      const old = new Set((prev as string[] | null) ?? []);
      const now = new Set((next as string[] | null) ?? []);
      for (const f of now) if (!old.has(f)) changes.push({ field: `lock:${f}`, label: `${FIELD_LABELS[f] ?? f} alanı`, from: "serbest", to: "KİLİTLENDİ" });
      for (const f of old) if (!now.has(f)) changes.push({ field: `lock:${f}`, label: `${FIELD_LABELS[f] ?? f} alanı`, from: "kilitli", to: "kilidi açıldı" });
      continue;
    }
    if (auditSame(field, prev, next)) continue;
    // Ham değerler: geri alma için (görünen metin uzun alanlarda kısaltılır). Yalnız düzenlenebilir alan değerleri.
    changes.push({ field, label: FIELD_LABELS[field] ?? field, from: auditFmt(field, prev), to: auditFmt(field, next), fromRaw: prev ?? null, toRaw: next ?? null });
  }
  return changes;
}
