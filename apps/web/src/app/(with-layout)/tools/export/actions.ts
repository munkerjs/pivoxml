"use server";
// Dışa Aktar (XML) server action'ları: CRUD + kalem yönetimi + üretim + ürün arama.
import { revalidatePath } from "next/cache";
import {
  createExportFeed, updateExportFeed, deleteExportFeeds, listExportFeeds, getExportFeed,
  addExportItems, updateExportItemMargin, removeExportItems, listExportItems,
  listMasterStockCardsPage, listMscForExportRules,
  listAllFeedProductsPage, bulkCreateMscFromProducts, listMscIdsBySourceProducts, countMscCards,
  listAllShopProducts, takeIntoCatalog, rotateExportToken, getExportGeneratedXml,
  listFeedsForExportPicker, listMscIdsByFeed,
  type ExportFeedRow, type ExportFeedInput, type ExportItemRow, type ExportRules, type ExportFeedPickOption,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { limitBlock } from "@/lib/planLimits";
import { generateExportXml } from "@/lib/exportFeeds/generate";
import { removeExportImages } from "@/lib/exportFeeds/images";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const NO_SESSION = { ok: false as const, error: "Oturum bulunamadı." };

export async function listExportsAction(): Promise<ExportFeedRow[]> {
  const tid = await currentTenantId();
  return tid ? listExportFeeds(tid) : [];
}

export async function saveExportAction(id: string | null, input: ExportFeedInput): Promise<R<{ id: string }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  if (!input.name?.trim()) return { ok: false, error: "İsim gerekli." };
  const isPriceSource = (s: string) => s === "price" || s === "priceExVat";
  const clean: ExportFeedInput = {
    ...input,
    name: input.name.trim(),
    fields: (input.fields ?? []).map((f) => ({
      tag: f.tag.trim(), source: f.source,
      // İskonto yalnız fiyat kaynaklarında saklanır; 0/negatifse alan çıkar.
      ...(isPriceSource(f.source) && f.discountPct && f.discountPct > 0 ? { discountPct: f.discountPct } : {}),
    })).filter((f) => f.tag && f.source),
    allowedIps: (input.allowedIps ?? []).map((s) => s.trim()).filter(Boolean),
    rules: input.rules
      ? { ...input.rules, conditions: (input.rules.conditions ?? []).filter((c) => c.field && c.op) }
      : null,
  };
  try {
    if (id) { await updateExportFeed(tid, id, clean); revalidatePath("/tools/export"); return { ok: true, id }; }
    const row = await createExportFeed(tid, clean);
    revalidatePath("/tools/export");
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Kural önizleme: kurala uyan ürün sayısı + ilk birkaç örnek (canlı, kaydetmeden). */
export async function previewRulesAction(rules: ExportRules): Promise<{ count: number; samples: string[] }> {
  const tid = await currentTenantId();
  if (!tid) return { count: 0, samples: [] };
  const cleaned: ExportRules = { ...rules, conditions: (rules.conditions ?? []).filter((c) => c.field && c.op) };
  const rows = await listMscForExportRules(tid, cleaned);
  return { count: rows.length, samples: rows.slice(0, 8).map((r) => (r as { name: string | null }).name ?? "—") };
}

/** Kısmi güncelleme — detay sekmeleri (Ayarlar/Fiyat/Kurallar/IP) yalnız kendi bölümünü kaydeder. */
export async function patchExportAction(id: string, patch: Partial<ExportFeedInput>): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  if (patch.name !== undefined && !patch.name.trim()) return { ok: false, error: "İsim gerekli." };
  const isPriceSource = (s: string) => s === "price" || s === "priceExVat";
  const clean: Partial<ExportFeedInput> = { ...patch };
  if (patch.name !== undefined) clean.name = patch.name.trim();
  if (patch.fields !== undefined) {
    clean.fields = patch.fields.map((f) => ({
      tag: f.tag.trim(), source: f.source,
      ...(isPriceSource(f.source) && f.adjustType ? { adjustType: f.adjustType } : {}),
      ...(isPriceSource(f.source) && f.adjustPct && f.adjustPct !== 0 ? { adjustPct: f.adjustPct } : {}),
    })).filter((f) => f.tag && f.source);
  }
  if (patch.allowedIps !== undefined) clean.allowedIps = (patch.allowedIps ?? []).map((s) => s.trim()).filter(Boolean);
  if (patch.rules !== undefined && patch.rules) {
    clean.rules = { ...patch.rules, conditions: (patch.rules.conditions ?? []).filter((c) => c.field && c.op) };
  }
  try {
    await updateExportFeed(tid, id, clean);
    revalidatePath(`/tools/export/${id}`);
    revalidatePath("/tools/export");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteExportAction(id: string): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  await deleteExportFeeds(tid, [id]);
  await removeExportImages(id).catch(() => {}); // aynalanan görselleri diskten temizle
  revalidatePath("/tools/export");
  return { ok: true };
}

export async function generateNowAction(id: string): Promise<R<{ count: number; capped?: boolean }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  const r = await generateExportXml(tid, id);
  revalidatePath(`/tools/export/${id}`);
  return r.ok ? { ok: true, count: r.count ?? 0, capped: r.capped } : { ok: false, error: r.error ?? "Üretim başarısız" };
}

export async function fetchExportItems(exportId: string, q: { pageIndex: number; pageSize: number; globalFilter: string }): Promise<{ rows: ExportItemRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  return listExportItems(tid, exportId, { pageIndex: q.pageIndex, pageSize: q.pageSize, search: q.globalFilter || undefined });
}

export async function addItemsAction(
  exportId: string,
  items: { mscId: string; marginType: "percent" | "fixed"; marginValue: number }[],
): Promise<R<{ added: number }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  try {
    const added = await addExportItems(tid, exportId, items);
    return { ok: true, added };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function updateItemMarginAction(itemId: string, marginType: "percent" | "fixed", marginValue: number): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  await updateExportItemMargin(tid, itemId, marginType, marginValue);
  return { ok: true };
}

export async function removeItemsAction(exportId: string, itemIds: string[]): Promise<R> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  await removeExportItems(tid, exportId, itemIds);
  return { ok: true };
}

export interface MscPickRow { id: string; name: string | null; sku: string | null; brand: string | null; stock: number | null }
export type MscPickFilter = "all" | "sold" | "manual";

/** Ürün seçici — MSC araması. filter: 'sold' = yayında olanlar, 'manual' = manuel ürünler. feedId: feed filtresi. */
export async function searchMscAction(search: string, filter: MscPickFilter = "all", feedId?: string, pageIndex = 0): Promise<{ rows: MscPickRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const filters = {
    ...(filter === "sold" ? { sold: "yes" as const } : filter === "manual" ? { source: "manual" as const } : {}),
    ...(feedId ? { feedId } : {}),
  };
  const { rows, total } = await listMasterStockCardsPage(tid, { pageIndex, pageSize: 20, search: search || undefined, filters: Object.keys(filters).length ? filters : undefined });
  return { rows: rows.map((m) => ({ id: m.id, name: m.name, sku: m.sku, brand: m.brand, stock: m.stock })), total };
}

export interface PoolPickRow { id: string; name: string | null; sku: string | null; brand: string | null; stock: number | null; converted: boolean }

/** Ürün seçici — Bekleme Havuzu sekmesi: tedarikçi feed'lerinden gelen ham ürünler. feedId: feed filtresi. */
export async function searchPoolAction(search: string, feedId?: string, pageIndex = 0): Promise<{ rows: PoolPickRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const { rows, total } = await listAllFeedProductsPage(tid, { pageIndex, pageSize: 20, search: search || undefined, filters: feedId ? { feedId } : undefined });
  return {
    rows: rows.map((p) => ({ id: p.id, name: p.name, sku: p.sku, brand: p.brand, stock: p.stock, converted: !!p.mscId })),
    total,
  };
}

/** Bekleme havuzundan seçilen ürünleri MSC'ye çevirir (yoksa) ve XML'e kalem olarak ekler. */
export async function addPoolItemsAction(
  exportId: string, poolIds: string[], marginType: "percent" | "fixed", marginValue: number,
): Promise<R<{ added: number }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  if (!poolIds.length) return { ok: false, error: "Ürün seçilmedi." };
  const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı");
  if (lim) return { ok: false, error: lim };
  try {
    await bulkCreateMscFromProducts(tid, poolIds); // idempotent — zaten çevrilmişleri atlar
    const mscIds = await listMscIdsBySourceProducts(tid, poolIds);
    if (!mscIds.length) return { ok: false, error: "Ürünler karta çevrilemedi." };
    const added = await addExportItems(tid, exportId, mscIds.map((mscId) => ({ mscId, marginType, marginValue })));
    return { ok: true, added };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Ürün seçici — Dükkan Ürünleri sekmesi: dükkânların girdiği ürün havuzu. */
export async function searchShopProductsAction(search: string): Promise<{ rows: PoolPickRow[]; total: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0 };
  const { rows, total } = await listAllShopProducts(tid, 0, 20, { search: search || undefined });
  return {
    rows: rows.map((p) => ({ id: p.id, name: p.name, sku: p.sku, brand: p.brand, stock: p.stock, converted: p.status === "linked" })),
    total,
  };
}

/** Dükkân ürünlerini kataloğa alır (MSC oluşturur/bağlar) ve XML'e kalem olarak ekler. */
export async function addShopItemsAction(
  exportId: string, shopIds: string[], marginType: "percent" | "fixed", marginValue: number,
): Promise<R<{ added: number }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  if (!shopIds.length) return { ok: false, error: "Ürün seçilmedi." };
  const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı");
  if (lim) return { ok: false, error: lim };
  try {
    const mscIds: string[] = [];
    for (const id of shopIds) {
      try { const r = await takeIntoCatalog(tid, id); mscIds.push(r.mscId); } catch { /* atla */ }
    }
    if (!mscIds.length) return { ok: false, error: "Ürünler kataloğa alınamadı." };
    const added = await addExportItems(tid, exportId, mscIds.map((mscId) => ({ mscId, marginType, marginValue })));
    return { ok: true, added };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** Ürün seçici — "Feed'den Ekle" sekmesi: bu tenant'ın tüm feed'leri + karta çevrilmiş ürün sayıları. */
export async function listExportFeedSourcesAction(): Promise<ExportFeedPickOption[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listFeedsForExportPicker(tid);
}

/** Seçilen feed'den türeyen TÜM (silinmemiş) satış kartlarını XML'e kalem olarak ekler.
 *  Idempotent (aynı ürün tekrar eklenirse marjı güncellenir); büyük feed'ler için parça parça yazar
 *  (Postgres bind-parametre sınırına takılmasın diye 2000'lik gruplar). */
export async function addFeedProductsAction(
  exportId: string, feedId: string, marginType: "percent" | "fixed", marginValue: number,
): Promise<R<{ added: number }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  if (!feedId) return { ok: false, error: "Feed seçilmedi." };
  try {
    const mscIds = await listMscIdsByFeed(tid, feedId);
    if (!mscIds.length) return { ok: false, error: "Bu feed'den henüz satış kartı türememiş (ürünler Bekleme Havuzu'nda olabilir)." };
    let added = 0;
    for (let i = 0; i < mscIds.length; i += 2000) {
      const chunk = mscIds.slice(i, i + 2000);
      added += await addExportItems(tid, exportId, chunk.map((mscId) => ({ mscId, marginType, marginValue })));
    }
    return { ok: true, added };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

const ADD_ALL_CAP = 20000; // "Eşleşenlerin tümü" üst sınırı — aşımda uyarılır

/** Aktif filtreye (sekme + arama + feed) uyan TÜM ürünleri tek seferde XML'e ekler. pool/shop sekmelerinde
 *  önce karta çevirir (plan limiti kontrol edilir), sold/manual'da mevcut MSC'leri ekler. Idempotent, parça
 *  parça yazar. capped=true → eşleşme üst sınırı aştı, ilk ADD_ALL_CAP eklendi. */
export async function addAllMatchingAction(
  exportId: string, tab: "sold" | "manual" | "pool" | "shop",
  filter: { search?: string; feedId?: string },
  marginType: "percent" | "fixed", marginValue: number,
): Promise<R<{ added: number; capped: boolean }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  const search = filter.search?.trim() || undefined;
  const feedId = filter.feedId || undefined;
  const addMscIds = async (mscIds: string[]): Promise<number> => {
    let added = 0;
    for (let i = 0; i < mscIds.length; i += 2000) {
      added += await addExportItems(tid, exportId, mscIds.slice(i, i + 2000).map((mscId) => ({ mscId, marginType, marginValue })));
    }
    return added;
  };
  try {
    if (tab === "pool") {
      const { rows, total } = await listAllFeedProductsPage(tid, { pageIndex: 0, pageSize: ADD_ALL_CAP, search, filters: feedId ? { feedId } : undefined });
      const poolIds = rows.map((r) => r.id);
      if (!poolIds.length) return { ok: false, error: "Eşleşen ürün yok." };
      // Plan limiti GERÇEK tavan olarak: adding = karta çevrilecek YENİ ürün (zaten MSC'si olanlar hariç).
      const newCount = rows.filter((r) => !r.mscId).length;
      if (newCount > 0) {
        const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı", newCount);
        if (lim) return { ok: false, error: lim };
      }
      // bulkCreateMscFromProducts satır başına ~43 kolon → tek insert'te 65535 bind-param sınırı; 1000'lik gruplar (auto-stock ile aynı).
      for (let i = 0; i < poolIds.length; i += 1000) await bulkCreateMscFromProducts(tid, poolIds.slice(i, i + 1000));
      const mscIds = await listMscIdsBySourceProducts(tid, poolIds);
      if (!mscIds.length) return { ok: false, error: "Eşleşen ürünler karta çevrilemedi (dövizli ürünlerde kur bekleniyor olabilir) — XML'e ürün eklenmedi." };
      const added = await addMscIds(mscIds);
      return { ok: true, added, capped: total > ADD_ALL_CAP };
    }
    if (tab === "shop") {
      const { rows, total } = await listAllShopProducts(tid, 0, ADD_ALL_CAP, { search });
      const shopIds = rows.map((r) => r.id);
      if (!shopIds.length) return { ok: false, error: "Eşleşen ürün yok." };
      // adding = gerçekten YENİ kart açacaklar (zaten MSC'ye bağlı ya da barkodla kataloğa eşleşenler hariç).
      const newCount = rows.filter((r) => !r.mscId && !r.catalogMscId).length;
      if (newCount > 0) {
        const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı", newCount);
        if (lim) return { ok: false, error: lim };
      }
      const mscIds: string[] = [];
      for (const id of shopIds) { try { const r = await takeIntoCatalog(tid, id); mscIds.push(r.mscId); } catch { /* atla */ } }
      if (!mscIds.length) return { ok: false, error: "Eşleşen dükkan ürünleri kataloğa alınamadı — XML'e ürün eklenmedi." };
      const added = await addMscIds(mscIds);
      return { ok: true, added, capped: total > ADD_ALL_CAP };
    }
    // sold / manual — mevcut MSC'ler
    const filters = {
      ...(tab === "sold" ? { sold: "yes" as const } : { source: "manual" as const }),
      ...(feedId ? { feedId } : {}),
    };
    const { rows, total } = await listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: ADD_ALL_CAP, search, filters });
    const mscIds = rows.map((m) => m.id);
    if (!mscIds.length) return { ok: false, error: "Eşleşen ürün yok." };
    const added = await addMscIds(mscIds);
    return { ok: true, added, capped: total > ADD_ALL_CAP };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function getExportAction(id: string): Promise<ExportFeedRow | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return (await getExportFeed(tid, id)) ?? null;
}

/** Bağlantıyı yenile: yeni token üretir → eski URL çalışmaz olur. Yeni token'ı döner. */
export async function rotateTokenAction(id: string): Promise<R<{ token: string }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  try {
    const token = await rotateExportToken(tid, id);
    revalidatePath(`/tools/export/${id}`);
    revalidatePath("/tools/export");
    return { ok: true, token };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** XML önizleme: üretilmiş XML'in ilk N ürününü döndürür (alan eşlemesini dışarı açmadan görmek için). */
export async function previewXmlAction(id: string, limit = 3): Promise<R<{ xml: string; total: number; shown: number }>> {
  const tid = await currentTenantId();
  if (!tid) return NO_SESSION;
  const full = (await getExportGeneratedXml(tid, id)) ?? "";
  if (!full.trim()) return { ok: false, error: "Henüz XML üretilmedi. Önce \"Şimdi Üret\" ile üretin." };
  const products = full.match(/ {2}<product>[\s\S]*?<\/product>/g) ?? [];
  const head = full.split("<products>")[0]?.trim() ?? `<?xml version="1.0" encoding="UTF-8"?>`;
  const shown = products.slice(0, limit);
  const xml = `${head}\n<products>\n${shown.join("\n")}\n</products>`;
  return { ok: true, xml, total: products.length, shown: shown.length };
}
