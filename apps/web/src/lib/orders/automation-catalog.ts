// Sipariş otomasyon kataloğu + saf değerlendirici. İSTEMCİ-GÜVENLİ: sunucu/DB importu yok.
// UI (kural yazarı) ve motor (runner) aynı sabitleri/mantığı paylaşır.

export interface AutomationConditionLike { field: string; op: string; value: string }

/** Kuralın değerlendirildiği sipariş öznesi (ingest anında OrderUpsertInput'tan türetilir). */
export interface AutomationSubject {
  source: string;                 // woocommerce | trendyol | ...
  status: string;                 // normalized status
  total: number | null;           // KDV-hariç/dahil ciro (sipariş toplamı)
  profit: number | null;          // net kâr
  commission: number | null;      // pazaryeri komisyonu
  margin: number | null;          // kâr marjı % (profit/total*100)
  itemCount: number;              // kalem sayısı
  customer: string | null;
  email: string | null;
  channelId: string | null;
  shopMatch: boolean;             // barkod/SKU uyan bir dükkân var mı
}

export type FieldType = "number" | "text" | "source" | "status" | "bool";
export interface AutomationFieldDef { key: keyof AutomationSubject; label: string; type: FieldType }

export const AUTOMATION_FIELDS: AutomationFieldDef[] = [
  { key: "total", label: "Sipariş Tutarı (₺)", type: "number" },
  { key: "profit", label: "Net Kâr (₺)", type: "number" },
  { key: "commission", label: "Komisyon (₺)", type: "number" },
  { key: "margin", label: "Kâr Marjı (%)", type: "number" },
  { key: "itemCount", label: "Ürün Kalemi Sayısı", type: "number" },
  { key: "source", label: "Kaynak/Kanal", type: "source" },
  { key: "status", label: "Sipariş Durumu", type: "status" },
  { key: "customer", label: "Müşteri Adı", type: "text" },
  { key: "email", label: "E-posta", type: "text" },
  { key: "shopMatch", label: "Dükkânla Eşleşiyor", type: "bool" },
];

export const OPS_BY_TYPE: Record<FieldType, { op: string; label: string }[]> = {
  number: [
    { op: "gt", label: "büyüktür (>)" }, { op: "gte", label: "büyük eşit (≥)" },
    { op: "lt", label: "küçüktür (<)" }, { op: "lte", label: "küçük eşit (≤)" },
    { op: "eq", label: "eşittir (=)" }, { op: "ne", label: "eşit değil (≠)" },
  ],
  text: [
    { op: "contains", label: "içerir" }, { op: "not_contains", label: "içermez" },
    { op: "eq", label: "eşittir" }, { op: "ne", label: "eşit değil" },
  ],
  source: [
    { op: "eq", label: "eşittir" }, { op: "ne", label: "eşit değil" }, { op: "in", label: "şunlardan biri (virgüllü)" },
  ],
  status: [
    { op: "eq", label: "eşittir" }, { op: "ne", label: "eşit değil" }, { op: "in", label: "şunlardan biri (virgüllü)" },
  ],
  bool: [
    { op: "is_true", label: "evet" }, { op: "is_false", label: "hayır" },
  ],
};

export const SOURCE_OPTIONS: { value: string; label: string }[] = [
  { value: "woocommerce", label: "WooCommerce" },
  { value: "trendyol", label: "Trendyol" },
  { value: "hepsiburada", label: "Hepsiburada" },
  { value: "n11", label: "N11" },
  { value: "smartstore", label: "SmartStore" },
  { value: "shop", label: "Dükkân" },
];

export const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "pending", label: "Bekliyor" },
  { value: "processing", label: "Hazırlanıyor" },
  { value: "shipped", label: "Kargoda" },
  { value: "delivered", label: "Teslim Edildi" },
  { value: "cancelled", label: "İptal" },
  { value: "returned", label: "İade" },
  { value: "refunded", label: "Para İadesi" },
];

export function fieldType(key: string): FieldType | null {
  return AUTOMATION_FIELDS.find((f) => f.key === key)?.type ?? null;
}

function evalCondition(c: AutomationConditionLike, s: AutomationSubject): boolean {
  const type = fieldType(c.field);
  if (!type) return false;
  const raw = (s as unknown as Record<string, unknown>)[c.field];

  if (type === "number") {
    const v = typeof raw === "number" ? raw : null;
    if (v == null) return false;
    const n = parseFloat(c.value);
    if (Number.isNaN(n)) return false;
    switch (c.op) {
      case "gt": return v > n;
      case "gte": return v >= n;
      case "lt": return v < n;
      case "lte": return v <= n;
      case "eq": return v === n;
      case "ne": return v !== n;
      default: return false;
    }
  }

  if (type === "bool") {
    const v = Boolean(raw);
    return c.op === "is_true" ? v : c.op === "is_false" ? !v : false;
  }

  // text / source / status — büyük/küçük harf duyarsız
  const v = String(raw ?? "").toLowerCase().trim();
  const target = String(c.value ?? "").toLowerCase().trim();
  switch (c.op) {
    case "eq": return v === target;
    case "ne": return v !== target;
    case "contains": return target !== "" && v.includes(target);
    case "not_contains": return target === "" || !v.includes(target);
    case "in": return target.split(",").map((x) => x.trim()).filter(Boolean).includes(v);
    default: return false;
  }
}

/** Tüm koşulları logic'e göre birleştir. Boş koşul listesi asla tetiklemez. */
export function evalAutomation(conditions: AutomationConditionLike[], logic: "and" | "or", s: AutomationSubject): boolean {
  if (!conditions.length) return false;
  const results = conditions.map((c) => evalCondition(c, s));
  return logic === "or" ? results.some(Boolean) : results.every(Boolean);
}
