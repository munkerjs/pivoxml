// İçerik dışa/içe aktarma dosya biçimi (saf): Excel/CSV kolonları ↔ içe aktarma kaydı. Dışa aktarılan dosya düzenlenip
// AYNEN geri yüklenebilir; bağlam kolonları (SKU, tedarikçi adı, site linki…) içe aktarmada yok sayılır, boş hücre = değişmez.
import type { ContentExportRow } from "@velocity/db";

type Field = "mscId" | "name" | "metaTitle" | "metaDescription" | "metaKeywords" | "shortDescription" | "longDescription"
  | "compatiblePrinters" | "sources" | "confidence" | "notes";

/** Düzenlenebilir kolonlar: başlık + kabul edilen eş adlar (küçük harf, Türkçe/İngilizce). */
const EDIT: { field: Field; header: string; aliases: string[]; list?: "keywords" | "lines" }[] = [
  { field: "mscId", header: "Kart ID", aliases: ["kart id", "mscid", "msc id", "id"] },
  { field: "name", header: "Ürün Adı", aliases: ["ürün adı", "yeni ürün adı", "name", "ad"] },
  { field: "metaTitle", header: "Meta Başlık", aliases: ["meta başlık", "metatitle", "meta title", "seo başlık"] },
  { field: "metaDescription", header: "Meta Açıklama", aliases: ["meta açıklama", "metadescription", "meta description", "seo açıklama"] },
  { field: "metaKeywords", header: "Anahtar Kelimeler", aliases: ["anahtar kelimeler", "metakeywords", "meta keywords", "keywords"], list: "keywords" },
  { field: "shortDescription", header: "Kısa Açıklama (HTML)", aliases: ["kısa açıklama (html)", "kısa açıklama", "shortdescription", "short description"] },
  { field: "longDescription", header: "Uzun Açıklama (HTML)", aliases: ["uzun açıklama (html)", "uzun açıklama", "açıklama", "longdescription", "long description", "description"] },
  { field: "compatiblePrinters", header: "Uyumlu Yazıcılar", aliases: ["uyumlu yazıcılar", "uyumlu cihazlar", "compatibleprinters"], list: "lines" },
  { field: "sources", header: "Kaynaklar", aliases: ["kaynaklar", "kaynak", "sources"], list: "lines" },
  { field: "confidence", header: "Güven", aliases: ["güven", "confidence"] },
  { field: "notes", header: "Not", aliases: ["not", "notlar", "notes"] },
];
const CONF_IN: Record<string, "high" | "medium" | "low"> = { high: "high", "yüksek": "high", yuksek: "high", medium: "medium", orta: "medium", low: "low", "düşük": "low", dusuk: "low" };

const EXCEL_CELL_MAX = 32000;
// tr küçültme "ID"yi "ıd" yapar → ı/i farkı yok sayılır (başlık ve eş ad aynı yoldan geçer).
const norm = (h: string) => h.trim().toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/\s+/g, " ");
const splitList = (v: string, kind: "keywords" | "lines") =>
  v.split(kind === "keywords" ? /[;,\n]/ : /[;\n]/).map((x) => x.trim()).filter(Boolean);

/** Excel/CSV satırları → içe aktarma kayıtları (parseContentList'e verilir). Kart ID kolonu yoksa hata. */
export function tableToContentList(headers: string[], rows: string[][]): { list: Record<string, unknown>[]; error?: string } {
  const idx = new Map<Field, number>();
  headers.forEach((h, i) => {
    const col = EDIT.find((c) => c.aliases.some((a) => norm(a) === norm(h)));
    if (col && !idx.has(col.field)) idx.set(col.field, i);
  });
  if (!idx.has("mscId")) return { list: [], error: "\"Kart ID\" kolonu bulunamadı — dosyayı Dışa Aktar'dan ya da örnek şablondan alın." };
  const list = rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const c of EDIT) {
      const i = idx.get(c.field);
      if (i == null) continue;
      const v = (r[i] ?? "").trim();
      if (!v) continue;
      if (c.field === "confidence") o.confidence = CONF_IN[norm(v)] ?? null;
      else o[c.field] = c.list ? splitList(v, c.list) : v;
    }
    return o;
  });
  return { list };
}

export interface ExportOptions { descriptions: boolean }

/** Dışa aktarma satırı → Excel kaydı (kolon sırası = dosyadaki sıra). Düzenlenebilir alanlar MEVCUT değerle dolu gelir. */
export function exportRowToSheet(r: ContentExportRow, o: ExportOptions): Record<string, unknown> {
  const rec: Record<string, unknown> = {
    "Kart ID": r.id, "Mevcut Ad": r.name, "SKU": r.sku ?? "", "Barkod": r.barcode ?? "", "Marka": r.brand ?? "", "Kategori": r.category ?? "",
    "Tedarikçi": r.supplier ?? "", "Tedarikçi Ürün Adı": r.supplierProductName ?? "", "Site Linki": r.siteUrl ?? "", "Görsel": r.image ?? "",
    "SEF URL (değişmez)": r.sefUrl ?? "",
    "Ürün Adı": r.name, "Meta Başlık": r.metaTitle ?? "", "Meta Açıklama": r.metaDescription ?? "", "Anahtar Kelimeler": r.metaKeywords.join(", "),
  };
  // Excel hücresi en fazla 32.767 karakter: daha uzun açıklama boş bırakılır (boş = değişmez → geri yüklemede kesilmez).
  const cell = (v: string | null) => (v && v.length <= EXCEL_CELL_MAX ? v : "");
  if (o.descriptions) { rec["Kısa Açıklama (HTML)"] = cell(r.shortDescription); rec["Uzun Açıklama (HTML)"] = cell(r.longDescription); }
  rec["Uyumlu Yazıcılar"] = ""; rec["Kaynaklar"] = ""; rec["Güven"] = ""; rec["Not"] = "";
  return rec;
}

/** Dışa aktarma satırı → JSON kaydı: içe aktarma alanları + salt-okunur `current` bağlamı (içe aktarmada yok sayılır). */
export function exportRowToJson(r: ContentExportRow, o: ExportOptions): Record<string, unknown> {
  return {
    mscId: r.id, name: r.name, metaTitle: r.metaTitle, metaDescription: r.metaDescription, metaKeywords: r.metaKeywords,
    ...(o.descriptions ? { shortDescription: r.shortDescription, longDescription: r.longDescription } : {}),
    compatiblePrinters: [], sources: [], confidence: null, notes: null,
    current: {
      sku: r.sku, barcode: r.barcode, brand: r.brand, category: r.category, supplier: r.supplier,
      supplierProductName: r.supplierProductName, siteUrl: r.siteUrl, image: r.image, sefUrl: r.sefUrl, lockedFields: r.lockedFields,
    },
  };
}
