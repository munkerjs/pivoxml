"use server";
// İçerik içe/dışa aktarma: dosyadaki (JSON / Excel / CSV) ad/meta/açıklamaları ürün kartlarıyla yan yana önizle, onaylananların
// YALNIZ DEĞİŞEN alanlarını karta yaz, o alanları kilitle (feed/AI ezmesin) ve siteye yalnız onları gönder.
// SEF URL'e DOKUNULMAZ (dizinli adresler değişmesin).
import { listMscsByIdsOrSkus, getMasterStockCard, updateMasterStockCard, countAllMscIds, getMscFacets, getBrandCategoryFacets } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { CONTENT_LIMITS, parseContentImport, parseContentList, type ContentItem } from "@/lib/contentImport/parse";
import { tableToContentList } from "@/lib/contentImport/table";
import { exportQueryToFilters, type ContentExportQuery } from "@/lib/contentImport/exportQuery";
import { parseExcelFile } from "@/lib/excelManagement/parse";
import { resyncPublishedFull } from "../[id]/publishActions";
import { cleanBrand, compatibleTitleIssues, isCompatibleProductText, isOemBrand, type PolicyIssue } from "@/lib/merchantPolicy";

/** Karta yazılabilen içerik alanları (kilit adlarıyla aynı). */
type ContentField = "name" | "metaTitle" | "metaDescription" | "metaKeywords" | "shortDescription" | "longDescription";
const SITE_FIELDS: ContentField[] = ["name", "shortDescription", "longDescription", "metaTitle", "metaDescription"];

export interface ContentPreviewRow {
  item: ContentItem;
  current: { name: string; brand: string | null; metaTitle: string | null; metaDescription: string | null; shortLen: number; longLen: number; lockedFields: string[]; sefUrl: string | null; image: string | null } | null;
  /** Dosyada dolu VE karttakinden farklı alanlar — yalnız bunlar yazılır. Boş = değişiklik yok. */
  changed: ContentField[];
  /** Google Merchant ihlali (muadil adı OEM ile başlıyor / "orijinal"). Doluysa ad UYGULANMAZ. */
  policy: PolicyIssue[];
  /** Önizleme için temizlenmiş HTML (sitede ne görüneceği). */
  shortHtml: string; longHtml: string;
}

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim() === (b ?? "").trim();
/** Dosyadaki değer sınıra kırpıldıysa ve kartın değeri onunla başlıyorsa DEĞİŞMEMİŞ say (dışa aktar → aynen geri yükle uzun alanı kesmesin). */
const sameOrClipped = (a: string, b: string | null | undefined, max: number) => same(a, b) || (a.length === max && (b ?? "").trim().startsWith(a));

function changedFields(item: ContentItem, m: { name: string; metaTitle?: string | null; metaDescription?: string | null; metaKeywords?: string[] | null; shortDescription?: string | null; longDescription?: string | null }): ContentField[] {
  const out: ContentField[] = [];
  if (item.name && !sameOrClipped(item.name, m.name, CONTENT_LIMITS.name)) out.push("name");
  if (item.metaTitle && !sameOrClipped(item.metaTitle, m.metaTitle, CONTENT_LIMITS.metaTitle)) out.push("metaTitle");
  if (item.metaDescription && !sameOrClipped(item.metaDescription, m.metaDescription, CONTENT_LIMITS.metaDescription)) out.push("metaDescription");
  if (item.metaKeywords.length && item.metaKeywords.join("|") !== (m.metaKeywords ?? []).map((k) => k.trim().slice(0, CONTENT_LIMITS.keyword)).filter(Boolean).slice(0, CONTENT_LIMITS.keywords).join("|")) out.push("metaKeywords");
  // Açıklamalar iki taraf da temizlenerek kıyaslanır: feed'den gelen ham HTML, dışa aktar → aynen geri yükle'de "değişti" sayılmasın.
  if (item.shortDescription && !same(sanitizeHtml(item.shortDescription), sanitizeHtml(m.shortDescription ?? null))) out.push("shortDescription");
  if (item.longDescription && !same(sanitizeHtml(item.longDescription), sanitizeHtml(m.longDescription ?? null))) out.push("longDescription");
  return out;
}

/** Yeni ad Merchant muadil kuralına uyuyor mu? Muadillik: adda "muadil" işareti ya da kart markası üçüncü taraf
 *  (OEM değil) + uyumlu model listesi. OEM markalı kart (orijinal ürün) muadil sayılmaz ("Muadil" adı yoksa). */
function namePolicy(item: ContentItem, currentName?: string, cardBrand?: string | null): PolicyIssue[] {
  if (!item.name) return [];
  const oemCard = isOemBrand(cardBrand);
  const compatible = (isCompatibleProductText(item.name, currentName) && !(oemCard && !/\bmuadil\b/iu.test(item.name)))
    || (!!cleanBrand(cardBrand) && !oemCard && item.compatiblePrinters.length > 0);
  return compatibleTitleIssues(item.name, compatible);
}

async function buildPreview(t: string, items: ContentItem[], errors: string[]): Promise<{ ok: boolean; rows: ContentPreviewRow[]; errors: string[] }> {
  if (items.length > 5000) return { ok: false, rows: [], errors: ["Bir seferde en fazla 5000 ürün."] };
  const cards = new Map((await listMscsByIdsOrSkus(t, items.map((i) => i.mscId), [])).map((m) => [m.id, m]));
  const rows = items.map((item): ContentPreviewRow => {
    const m = cards.get(item.mscId);
    return {
      item,
      current: m ? {
        name: m.name, brand: m.brand ?? null, metaTitle: m.metaTitle ?? null, metaDescription: m.metaDescription ?? null,
        shortLen: (m.shortDescription ?? "").length, longLen: (m.longDescription ?? "").length, lockedFields: m.lockedFields ?? [],
        sefUrl: m.sefUrl ?? null, image: (m.images ?? [])[0] ?? null,
      } : null,
      changed: m ? changedFields(item, m) : [],
      policy: namePolicy(item, m?.name, m?.brand),
      shortHtml: sanitizeHtml(item.shortDescription), longHtml: sanitizeHtml(item.longDescription),
    };
  });
  const missing = rows.filter((r) => !r.current).length;
  return { ok: true, rows, errors: missing ? [...errors, `${missing} ürün bu hesapta bulunamadı (silinmiş ya da başka hesaba ait) — atlanır.`] : errors };
}

export async function previewContentImport(text: string): Promise<{ ok: boolean; rows: ContentPreviewRow[]; errors: string[] }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, rows: [], errors: ["Oturum yok."] };
  const { items, errors } = parseContentImport(text);
  return buildPreview(t, items, errors);
}

/** Excel (.xlsx) / CSV / JSON dosyası. Excel/CSV kolonları Dışa Aktar dosyasıyla aynı (bkz. lib/contentImport/table.ts). */
export async function previewContentFile(fd: FormData): Promise<{ ok: boolean; rows: ContentPreviewRow[]; errors: string[] }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, rows: [], errors: ["Oturum yok."] };
  const file = fd.get("file");
  if (!(file instanceof File)) return { ok: false, rows: [], errors: ["Dosya seçilmedi."] };
  if (/\.json$/i.test(file.name)) return previewContentImport(await file.text());
  try {
    const parsed = await parseExcelFile(new Uint8Array(await file.arrayBuffer()), file.name);
    const { list, error } = tableToContentList(parsed.headers, parsed.rows);
    if (error) return { ok: false, rows: [], errors: [error] };
    const { items, errors } = parseContentList(list);
    return buildPreview(t, items, errors.map((e) => e.replace(/^(\d+)\. kayıt/, (_, n) => `${Number(n) + 1}. satır`)));
  } catch (e) { return { ok: false, rows: [], errors: [(e as Error).message] }; }
}

/** Tek ürünü uygula (istemci sırayla çağırır — uzun listede zaman aşımı olmasın). Yalnız değişen alanlar yazılır ve kilitlenir. */
export async function applyContentItem(item: ContentItem, pushToSites: boolean): Promise<{ ok: boolean; synced?: number; failed?: number; error?: string; unchanged?: boolean }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  // İstemciden gelen veriyi tekrar doğrula (aynı kurallar).
  const parsed = parseContentList([item]).items[0];
  if (!parsed) return { ok: false, error: "Geçersiz kayıt." };
  const msc = await getMasterStockCard(t, parsed.mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  const changed = changedFields(parsed, msc);
  if (!changed.length) return { ok: true, synced: 0, failed: 0, unchanged: true };
  // Merchant Center yanlış beyan / muadil ürün kuralı: ihlalli ad karta YAZILMAZ (ürün reddi + hesap askısı riski).
  const issues = changed.includes("name") ? namePolicy(parsed, msc.name, msc.brand) : [];
  if (issues.length) return { ok: false, error: `Google Merchant kuralı: ${issues.map((i) => i.message).join(" ")}` };
  const has = (f: ContentField) => changed.includes(f);
  try {
    await updateMasterStockCard(t, parsed.mscId, {
      ...(has("name") ? { name: parsed.name! } : {}),
      ...(has("metaTitle") ? { metaTitle: parsed.metaTitle } : {}),
      ...(has("metaDescription") ? { metaDescription: parsed.metaDescription } : {}),
      ...(has("metaKeywords") ? { metaKeywords: parsed.metaKeywords } : {}),
      ...(has("shortDescription") ? { shortDescription: sanitizeHtml(parsed.shortDescription) } : {}),
      ...(has("longDescription") ? { longDescription: sanitizeHtml(parsed.longDescription) } : {}),
      lockedFields: [...new Set([...(msc.lockedFields ?? []), ...changed])],
    });
    const siteFields = SITE_FIELDS.filter(has);
    if (!pushToSites || !siteFields.length) return { ok: true, synced: 0, failed: 0 };
    const s = await resyncPublishedFull(parsed.mscId, true, siteFields);
    return { ok: s.failed === 0, synced: s.updated, failed: s.failed, error: s.failed ? `${s.failed} sitede gönderim başarısız` : undefined };
  } catch (e) { return { ok: false, error: (e as Error).message.slice(0, 200) }; }
}

/** Dışa Aktar seçenekleri: siteler, markalar, kategoriler. */
export async function getContentExportFacets(): Promise<{ channels: { id: string; name: string }[]; brands: string[]; categories: string[] }> {
  const t = await currentTenantId();
  if (!t) return { channels: [], brands: [], categories: [] };
  const [f, bc] = await Promise.all([getMscFacets(t), getBrandCategoryFacets(t)]);
  return { channels: f.channels.map((c) => ({ id: c.id, name: c.name })), brands: bc.brands, categories: bc.categories };
}

/** Seçime uyan ürün sayısı (indirmeden önce gösterilir). */
export async function countContentExport(q: ContentExportQuery): Promise<number> {
  const t = await currentTenantId();
  if (!t) return 0;
  return countAllMscIds(t, exportQueryToFilters(q), q.q || undefined);
}
