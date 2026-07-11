// Dışa Aktar XML üretimi: export'un kalemlerini (MSC + kalem marjı) okur, fiyatı hesaplar,
// seçili para birimine çevirir ve alan eşlemesine göre XML kurar. Hem UI "Şimdi Üret" hem
// worker cron'u bu fonksiyonu çağırır.
import {
  getExportFeed, listExportItemsWithMsc, listMscForExportRules, saveGeneratedXml, getTcmbRate, EXPORT_RULE_MAX,
  type ExportField, type MscRow,
} from "@velocity/db";
import { mscPricingOf } from "@/lib/msc/publishCore";
import { mirrorExportImages, gcExportImages } from "./images";
import { EXPORT_SOURCES, DEFAULT_EXPORT_FIELDS } from "./ruleCatalog";
export { EXPORT_SOURCES, DEFAULT_EXPORT_FIELDS } from "./ruleCatalog";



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

/** Fiyat alanı için çarpan: adjustType 'markup' → +%, 'discount' → -%. Eski discountPct = iskonto. */
function priceFactor(f: ExportField): number {
  const pct = f.adjustPct != null ? f.adjustPct : (f.discountPct ?? 0);
  if (!pct) return 1;
  const type = f.adjustType ?? (f.discountPct != null ? "discount" : "discount");
  return type === "markup" ? 1 + pct / 100 : 1 - pct / 100;
}

function fieldValue(
  f: ExportField, msc: MscRow, prices: { incVat: number; exVat: number },
  currency: string, rate: number, imgMap: Map<string, string>,
): string | string[] {
  const source = f.source;
  const factor = priceFactor(f);
  const money = (try_: number) => ((try_ * factor) / rate).toFixed(2); // TRY→hedef kur + alan iskontosu/artışı
  switch (source) {
    case "price": return money(prices.incVat);
    case "priceExVat": return money(prices.exVat);
    case "currency": return currency;
    // Yalnız BİZİM aynalanan URL'ler; indirilemeyen görsel hiç yazılmaz (tedarikçi URL'i XML'e sızmasın).
    case "images": return (msc.images ?? []).map((u) => imgMap.get(u)).filter((x): x is string => !!x);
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
export async function generateExportXml(tenantId: string, exportId: string): Promise<{ ok: boolean; count?: number; error?: string; capped?: boolean }> {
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
    const oos = exp.excludeOutOfStock !== false; // varsayılan: stokta olmayanı dahil etme
    const manual = await listExportItemsWithMsc(tenantId, exportId);
    const ruleMargin = { marginType: exp.rules?.marginType ?? "percent", marginValue: String(exp.rules?.marginValue ?? 0) };
    const ruleMscs = await listMscForExportRules(tenantId, exp.rules ?? null, oos); // stok filtresi SQL'de
    const capped = ruleMscs.length >= EXPORT_RULE_MAX; // kural eşleşmesi üst sınıra dayandı mı
    const seen = new Set(manual.map((r) => r.msc.id));
    let merged: { item: ItemLike; msc: MscRow }[] = [
      ...manual.map((r) => ({ item: r.item as ItemLike, msc: r.msc as MscRow })),
      ...ruleMscs.filter((m) => !seen.has(m.id)).map((m) => ({ item: ruleMargin, msc: m as MscRow })),
    ];
    // Stokta olmayanları hariç tut: kalem eklenmiş ürünler de dinamik olarak elenir (rule tarafı SQL'de elendi).
    if (oos) merged = merged.filter(({ msc }) => (msc.stock ?? 0) > 0);
    const fields = (exp.fields?.length ? exp.fields : DEFAULT_EXPORT_FIELDS) as ExportField[];

    // Görselleri KENDİ sistemimize aynala (tedarikçi URL'i XML'e sızmasın). Referans edilmeyenler GC ile silinir.
    const hasImageField = fields.some((f) => f.source === "images");
    let imgMap = new Map<string, string>();
    if (hasImageField) {
      const allUrls = merged.flatMap(({ msc }) => (msc.images ?? []) as string[]);
      const base = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "";
      const r = await mirrorExportImages(exportId, allUrls, base);
      imgMap = r.map;
      await gcExportImages(exportId, r.usedFiles).catch(() => {});
    } else {
      await gcExportImages(exportId, new Set()).catch(() => {}); // görsel alanı yoksa hepsini temizle
    }

    const parts: string[] = [`<?xml version="1.0" encoding="UTF-8"?>`, `<products>`];
    for (const { item, msc } of merged) {
      const prices = itemPricesTRY(msc, item);
      parts.push("  <product>");
      for (const f of fields) {
        const tag = safeTag(f.tag);
        const v = fieldValue(f, msc, prices, exp.currency, rate, imgMap);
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

    // Kural eşleşmesi üst sınıra dayandıysa (fazlası XML dışında kaldı) uyarıyı lastError'a "not" olarak yaz.
    const warn = capped ? `⚠ Kural eşleşmesi ${EXPORT_RULE_MAX.toLocaleString("tr-TR")} üründe sınırlandı — fazlası XML'e girmedi. Kuralı daraltın.` : null;
    await saveGeneratedXml(tenantId, exportId, { xml: parts.join("\n"), fxRate: rate, error: warn, itemCount: merged.length });
    return { ok: true, count: merged.length, capped };
  } catch (e) {
    const msg = (e as Error).message;
    await saveGeneratedXml(tenantId, exportId, { error: msg }).catch(() => {});
    return { ok: false, error: msg };
  }
}
