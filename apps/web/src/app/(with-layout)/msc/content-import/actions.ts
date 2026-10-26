"use server";
// İçerik içe aktarma: dosyadaki ad/meta/açıklamaları ürün kartlarıyla yan yana önizle, onaylananları karta yaz, alanları kilitle
// (feed/AI ezmesin) ve siteye yalnız içerik alanlarını gönder. SEF URL'e DOKUNULMAZ (dizinli adresler değişmesin).
import { listMscsByIdsOrSkus, getMasterStockCard, updateMasterStockCard } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { parseContentImport, type ContentItem } from "@/lib/contentImport/parse";
import { resyncPublishedFull } from "../[id]/publishActions";

export interface ContentPreviewRow {
  item: ContentItem;
  current: { name: string; metaTitle: string | null; metaDescription: string | null; shortLen: number; longLen: number; lockedFields: string[]; sefUrl: string | null; image: string | null } | null;
  /** Önizleme için temizlenmiş HTML (sitede ne görüneceği). */
  shortHtml: string; longHtml: string;
}

export async function previewContentImport(text: string): Promise<{ ok: boolean; rows: ContentPreviewRow[]; errors: string[] }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, rows: [], errors: ["Oturum yok."] };
  const { items, errors } = parseContentImport(text);
  if (items.length > 2000) return { ok: false, rows: [], errors: ["Bir seferde en fazla 2000 ürün."] };
  const cards = new Map((await listMscsByIdsOrSkus(t, items.map((i) => i.mscId), [])).map((m) => [m.id, m]));
  const rows = items.map((item): ContentPreviewRow => {
    const m = cards.get(item.mscId);
    return {
      item,
      current: m ? {
        name: m.name, metaTitle: m.metaTitle ?? null, metaDescription: m.metaDescription ?? null,
        shortLen: (m.shortDescription ?? "").length, longLen: (m.longDescription ?? "").length, lockedFields: m.lockedFields ?? [],
        sefUrl: m.sefUrl ?? null, image: (m.images ?? [])[0] ?? null,
      } : null,
      shortHtml: sanitizeHtml(item.shortDescription), longHtml: sanitizeHtml(item.longDescription),
    };
  });
  const missing = rows.filter((r) => !r.current).length;
  return { ok: true, rows, errors: missing ? [...errors, `${missing} ürün bu hesapta bulunamadı (silinmiş ya da başka hesaba ait) — atlanır.`] : errors };
}

const CONTENT_FIELDS = ["name", "shortDescription", "longDescription", "metaTitle", "metaDescription", "metaKeywords"];

/** Tek ürünü uygula (istemci sırayla çağırır — uzun listede zaman aşımı olmasın). */
export async function applyContentItem(item: ContentItem, pushToSites: boolean): Promise<{ ok: boolean; synced?: number; failed?: number; error?: string }> {
  const t = await currentTenantId();
  if (!t) return { ok: false, error: "Oturum yok." };
  // İstemciden gelen veriyi tekrar doğrula (aynı kurallar).
  const parsed = parseContentImport(JSON.stringify([item])).items[0];
  if (!parsed) return { ok: false, error: "Geçersiz kayıt." };
  const msc = await getMasterStockCard(t, parsed.mscId);
  if (!msc) return { ok: false, error: "Ürün bulunamadı." };
  try {
    await updateMasterStockCard(t, parsed.mscId, {
      name: parsed.name,
      ...(parsed.metaTitle ? { metaTitle: parsed.metaTitle } : {}),
      ...(parsed.metaDescription ? { metaDescription: parsed.metaDescription } : {}),
      ...(parsed.metaKeywords.length ? { metaKeywords: parsed.metaKeywords } : {}),
      ...(parsed.shortDescription ? { shortDescription: sanitizeHtml(parsed.shortDescription) } : {}),
      ...(parsed.longDescription ? { longDescription: sanitizeHtml(parsed.longDescription) } : {}),
      lockedFields: [...new Set([...(msc.lockedFields ?? []), ...CONTENT_FIELDS])],
    });
    if (!pushToSites) return { ok: true, synced: 0, failed: 0 };
    const s = await resyncPublishedFull(parsed.mscId, true, ["name", "shortDescription", "longDescription", "metaTitle", "metaDescription"]);
    return { ok: s.failed === 0, synced: s.updated, failed: s.failed, error: s.failed ? `${s.failed} sitede gönderim başarısız` : undefined };
  } catch (e) { return { ok: false, error: (e as Error).message.slice(0, 200) }; }
}
