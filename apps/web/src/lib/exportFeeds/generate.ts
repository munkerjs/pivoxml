// Dışa Aktar XML üretimi: export'un kalemlerini (MSC + kalem marjı) okur, fiyatı hesaplar,
// seçili para birimine çevirir ve alan eşlemesine göre XML kurar. Hem UI "Şimdi Üret" hem
// worker cron'u bu fonksiyonu çağırır.
import {
  getExportFeed, listExportItemsWithMsc, listMscForExportRules, saveGeneratedXml, getTcmbRate,
  type ExportField, type MscRow,
} from "@velocity/db";
import { mscPricingOf } from "@/lib/msc/publishCore";

/** Eşlenebilir sistem parametreleri (Alan Seçimi > "Eşle" listesi). */
export const EXPORT_SOURCES: { key: string; label: string }[] = [
  { key: "name", label: "Ürün Adı" },
  { key: "sku", label: "Stok Kodu (SKU)" },
  { key: "barcode", label: "Barkod" },
  { key: "modelNo", label: "Model No" },
  { key: "brand", label: "Marka" },
  { key: "category", label: "Kategori" },
  { key: "price", label: "Satış Fiyatı (KDV dahil, marjlı)" },
  { key: "priceExVat", label: "Satış Fiyatı (KDV hariç, marjlı)" },
  { key: "currency", label: "Para Birimi" },
  { key: "vatRate", label: "KDV Oranı" },
  { key: "stock", label: "Stok" },
  { key: "unit", label: "Stok Birimi" },
  { key: "minStock", label: "Min. Sipariş" },
  { key: "shortDescription", label: "Kısa Açıklama" },
  { key: "longDescription", label: "Uzun Açıklama" },
  { key: "images", label: "Görseller (<image> alt etiketleri)" },
  { key: "weight", label: "Desi/Ağırlık" },
  { key: "extraShipping", label: "Ek Kargo Ücreti" },
  { key: "sefUrl", label: "SEF URL" },
];

/** Varsayılan alan seti (yeni export formu bununla açılır). */
export const DEFAULT_EXPORT_FIELDS: ExportField[] = [
  { tag: "name", source: "name" },
  { tag: "sku", source: "sku" },
  { tag: "barcode", source: "barcode" },
  { tag: "brand", source: "brand" },
  { tag: "category", source: "category" },
  { tag: "price", source: "price" },
  { tag: "currency", source: "currency" },
  { tag: "vat", source: "vatRate" },
  { tag: "stock", source: "stock" },
  { tag: "description", source: "longDescription" },
  { tag: "images", source: "images" },
];

const escXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cdata = (s: string) => `<![CDATA[${s.replace(/\]\]>/g, "]]]]><![CDATA[>")}]]>`;
/** Etiket adı güvenliği: yalnız harf/rakam/altçizgi/tire; sayıyla başlıyorsa öne _ konur. */
const safeTag = (t: string) => {
  const clean = t.trim().replace(/[^\w-]/g, "_") || "field";
  return /^[A-Za-z_]/.test(clean) ? clean : `_${clean}`;
};

interface ItemLike { marginType: string; marginValue: string }

/** Kalem marjı uygulanmış KDV dahil/hariç TL fiyat. */
function itemPricesTRY(msc: MscRow, item: ItemLike): { incVat: number; exVat: number } {
  const p = mscPricingOf(msc);
  const mv = parseFloat(item.marginValue) || 0;
  const vat = (parseFloat(msc.vatRate ?? "") || 0) / 100;
  if (item.marginType === "fixed") {
    // Sabit marj KDV dahil fiyata TL olarak eklenir; hariç fiyata KDV'den arındırılarak yansır.
    return { incVat: p.saleIncVatTRY + mv, exVat: p.saleExVatTRY + mv / (1 + vat) };
  }
  const mul = 1 + mv / 100;
  return { incVat: p.saleIncVatTRY * mul, exVat: p.saleExVatTRY * mul };
}

function fieldValue(f: ExportField, msc: MscRow, prices: { incVat: number; exVat: number }, currency: string, rate: number): string | string[] {
  const source = f.source;
  const disc = f.discountPct && f.discountPct > 0 ? 1 - f.discountPct / 100 : 1; // alan başına iskonto (yalnız fiyatta)
  const money = (try_: number) => ((try_ * disc) / rate).toFixed(2); // TRY→hedef kur (TRY'de rate=1) + iskonto
  switch (source) {
    case "price": return money(prices.incVat);
    case "priceExVat": return money(prices.exVat);
    case "currency": return currency;
    case "images": return (msc.images ?? []) as string[];
    case "stock": return String(msc.stock ?? 0);
    case "vatRate": return String(parseFloat(msc.vatRate ?? "") || 0);
    default: {
      const v = (msc as unknown as Record<string, unknown>)[source];
      return v == null ? "" : String(v);
    }
  }
}

const HTML_SOURCES = new Set(["shortDescription", "longDescription"]);

/** Export XML'ini üretir ve DB'ye kaydeder. Hata olursa lastError'a yazar (XML'e dokunmaz). */
export async function generateExportXml(tenantId: string, exportId: string): Promise<{ ok: boolean; count?: number; error?: string }> {
  try {
    const exp = await getExportFeed(tenantId, exportId);
    if (!exp) return { ok: false, error: "Export bulunamadı" };
    // TRY=1; döviz seçildiyse TL fiyat kura bölünür. TCMB anlık erişilemezse SON BİLİNEN kurla devam et.
    let rate: number;
    try {
      rate = await getTcmbRate(exp.currency);
    } catch (e) {
      const last = parseFloat(exp.fxRate ?? "") || 0;
      if (last <= 0) throw new Error(`Kur alınamadı (${(e as Error).message}) ve kayıtlı kur yok`);
      rate = last;
    }
    // Kaynak 1: kalem kalem eklenen ürünler (kendi marjıyla). Kaynak 2: kurala uyan ürünler (kural marjıyla).
    // Aynı ürün her ikisinde de varsa MANUEL kalem kazanır (marjı korunur).
    const manual = await listExportItemsWithMsc(tenantId, exportId);
    const ruleMargin = { marginType: exp.rules?.marginType ?? "percent", marginValue: String(exp.rules?.marginValue ?? 0) };
    const ruleMscs = await listMscForExportRules(tenantId, exp.rules ?? null);
    const seen = new Set(manual.map((r) => r.msc.id));
    const merged: { item: ItemLike; msc: MscRow }[] = [
      ...manual.map((r) => ({ item: r.item as ItemLike, msc: r.msc as MscRow })),
      ...ruleMscs.filter((m) => !seen.has(m.id)).map((m) => ({ item: ruleMargin, msc: m as MscRow })),
    ];
    const fields = (exp.fields?.length ? exp.fields : DEFAULT_EXPORT_FIELDS) as ExportField[];

    const parts: string[] = [`<?xml version="1.0" encoding="UTF-8"?>`, `<products>`];
    for (const { item, msc } of merged) {
      const prices = itemPricesTRY(msc, item);
      parts.push("  <product>");
      for (const f of fields) {
        const tag = safeTag(f.tag);
        const v = fieldValue(f, msc, prices, exp.currency, rate);
        if (Array.isArray(v)) {
          parts.push(`    <${tag}>`);
          for (const u of v) parts.push(`      <image>${escXml(String(u))}</image>`);
          parts.push(`    </${tag}>`);
        } else {
          const body = HTML_SOURCES.has(f.source) && v !== "" ? cdata(v) : escXml(v);
          parts.push(`    <${tag}>${body}</${tag}>`);
        }
      }
      parts.push("  </product>");
    }
    parts.push("</products>");

    await saveGeneratedXml(tenantId, exportId, { xml: parts.join("\n"), fxRate: rate, error: null });
    return { ok: true, count: merged.length };
  } catch (e) {
    const msg = (e as Error).message;
    await saveGeneratedXml(tenantId, exportId, { error: msg }).catch(() => {});
    return { ok: false, error: msg };
  }
}
