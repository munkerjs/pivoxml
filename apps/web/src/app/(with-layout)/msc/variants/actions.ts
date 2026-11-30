"use server";
// Ürün Varyantları > Renk + Ürün detayı > Renk varyantları: elle renk grupları (msc_color_variants) ve sitelerdeki görünüm ayarı.
// Elle grubu olan kart sitede O grubu gösterir; kaydı olmayan kart Pivomart'ın addan otomatik eşleştirmesiyle çalışır;
// "katma" işaretli kart hiç eşleşmez. Değişiklik ilgili kartların yayında olduğu sitelere hemen yazılır (lib/colorVariants/push).
import {
  clearMscColor, deleteMscColorGroup, excludeMscColor, getMscColorRow, listChannelsPage, listMscColorCandidates, listMscColorExcluded,
  listMscColorGroups, listMscColorMembers, listMscColorUngrouped, saveMscColorGroup, COLOR_NONE, type MscColorGroupRow, type MscColorMember,
  getMasterStockCard, createMasterStockCard, findMscBySkuOrBarcode, countMscCards, softDeleteMscs,
  listVariantParents, findVariantParentForMsc, listPublicationsForMsc, getChannelCredentials,
} from "@velocity/db";
import { detachVariation, publishVariableGroup } from "@/lib/variants/publishVariable";
import { vstRequest } from "@/lib/woo/client";
import { stripColorFromName } from "@/lib/variants/variable";
import { limitBlock } from "@/lib/planLimits";
import { colorCopyName, colorCopySku, colorLabel } from "@/lib/colorVariants/duplicate";
import { currentTenantId } from "@/lib/tenant";
import { guessColor, suggestSiblings } from "@/lib/colorVariants/match";
import { seriesGroups } from "@/lib/colorVariants/series";
import { pushMscColors, type ColorPushResult } from "@/lib/colorVariants/push";
import { getPivomartState, savePivomartSettings } from "../../channels/[id]/pivomartActions";

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const pushSafeRaw = (tid: string, ids: string[]): Promise<ColorPushResult> =>
  pushMscColors(tid, ids).catch((e: Error) => ({ sites: 0, written: 0, failed: 1, errors: [e.message] }));

/** Varyasyonlu ürün (0209) bakımı: gruptan çıkan kartın varyasyonu sitede gizlenir (bağ çözülür); grup bir sitede varyasyonlu
 *  yayındaysa ana ürün + renkler yeniden gönderilir (yeni renk varyasyon olur). Hatalar renk push sonucuna eklenir. */
async function syncVariableGroups(tid: string, ids: string[], out: ColorPushResult): Promise<void> {
  const groups = new Map<string, Set<string>>(); // groupKey → kanal
  for (const mscId of ids) {
    for (const pub of await listPublicationsForMsc(tid, mscId).catch(() => [])) {
      if (!pub.wooParentId) continue;
      const vp = await findVariantParentForMsc(tid, mscId, pub.channelId).catch(() => null);
      if (!vp || vp.wooProductId !== pub.wooParentId) await detachVariation(tid, mscId, pub.channelId).catch((e: Error) => { out.errors.push(e.message); });
    }
    const row = await getMscColorRow(tid, mscId).catch(() => null);
    if (row && row.groupKey !== COLOR_NONE && !groups.has(row.groupKey)) {
      const parents = await listVariantParents(tid, row.groupKey).catch(() => []);
      groups.set(row.groupKey, new Set(parents.filter((p) => p.wooProductId).map((p) => p.channelId)));
    }
  }
  for (const [groupKey, channels] of groups) {
    for (const channelId of channels) {
      const r = await publishVariableGroup(tid, groupKey, channelId);
      if (!r.ok) { out.failed++; out.errors.push(r.error ?? "Varyasyonlu ürün güncellenemedi."); }
      else if (r.warnings?.length) out.errors.push(...r.warnings);
    }
  }
}
const pushSafe = async (tid: string, ids: string[]): Promise<ColorPushResult> => {
  const out = await pushSafeRaw(tid, ids);
  await syncVariableGroups(tid, ids, out).catch((e: Error) => { out.errors.push(e.message); });
  return out;
};

export interface CardColorSuggestion { id: string; name: string; sku: string | null; image: string | null; stock: number; color: string; inGroup: boolean }
export interface CardColorState {
  ok: boolean; error?: string;
  /** auto = kayıt yok (tema addan eşleştirir), group = elle grup, none = eşleştirmeye katma. */
  mode: "auto" | "group" | "none";
  groupKey: string | null;
  members: MscColorMember[];
  /** Addan tahmin edilen kendi rengi (yeni grup için varsayılan). */
  guess: string;
  /** Addan bulunan aday renkler (aynı marka). */
  suggestions: CardColorSuggestion[];
}

export async function getCardColorState(mscId: string): Promise<CardColorState> {
  const empty: CardColorState = { ok: false, mode: "auto", groupKey: null, members: [], guess: "", suggestions: [] };
  const tid = await currentTenantId();
  if (!tid || !isUuid(mscId)) return { ...empty, error: "Oturum yok." };
  try {
    const [row, cand] = await Promise.all([getMscColorRow(tid, mscId), listMscColorCandidates(tid, mscId)]);
    const members = row && row.groupKey !== COLOR_NONE ? await listMscColorMembers(tid, row.groupKey) : [];
    const self = cand.self;
    const sug = self ? suggestSiblings({ id: self.id, name: self.name }, cand.cards) : null;
    return {
      ok: true,
      mode: !row ? "auto" : row.groupKey === COLOR_NONE ? "none" : "group",
      groupKey: row && row.groupKey !== COLOR_NONE ? row.groupKey : null,
      members,
      guess: sug?.selfColor ?? (self ? guessColor(self.name) : ""),
      suggestions: (sug?.items ?? []).slice(0, 30).map((x) => ({
        id: x.card.id, name: x.card.name, sku: x.card.sku, image: x.card.image, stock: x.card.stock, color: x.color,
        inGroup: !!x.card.groupKey && x.card.groupKey !== COLOR_NONE && x.card.groupKey !== row?.groupKey,
      })),
    };
  } catch (e) {
    return { ...empty, error: (e as Error).message || "Okunamadı." };
  }
}

export async function saveColorGroup(groupKey: string | null, members: { mscId: string; color: string; hex?: string | null }[]):
  Promise<{ ok: true; groupKey: string; push: ColorPushResult } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok." };
  if (members.some((m) => !isUuid(m.mscId))) return { ok: false, error: "Geçersiz ürün." };
  try {
    const r = await saveMscColorGroup(tid, groupKey && isUuid(groupKey) ? groupKey : null, members);
    return { ok: true, groupKey: r.groupKey, push: await pushSafe(tid, r.affected) };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Kaydedilemedi." };
  }
}

export interface ColorCopyInput { color: string; hex?: string | null; listPrice?: string; stock?: number; sku?: string | null; barcode?: string | null }
export interface ColorCopyInfo { ok: boolean; error?: string; manual: boolean; name: string; sku: string | null; listPrice: string | null; stock: number; selfColor: string; groupColors: string[] }

/** "Renk olarak çoğalt" penceresinin başlangıç bilgisi. */
export async function getColorCopyInfo(mscId: string): Promise<ColorCopyInfo> {
  const empty: ColorCopyInfo = { ok: false, manual: false, name: "", sku: null, listPrice: null, stock: 0, selfColor: "", groupColors: [] };
  const tid = await currentTenantId();
  if (!tid || !isUuid(mscId)) return { ...empty, error: "Oturum yok." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc || msc.deletedAt) return { ...empty, error: "Kart bulunamadı." };
  const row = await getMscColorRow(tid, mscId);
  const members = row && row.groupKey !== COLOR_NONE ? await listMscColorMembers(tid, row.groupKey) : [];
  const self = members.find((m) => m.mscId === mscId);
  return {
    ok: true, manual: !msc.feedId && !msc.sourceFeedProductId, name: msc.name, sku: msc.sku ?? null, listPrice: msc.listPrice ?? null,
    stock: msc.stock ?? 0, selfColor: self?.color ?? guessColor(msc.name), groupColors: members.filter((m) => m.mscId !== mscId).map((m) => m.color),
  };
}

/**
 * Manuel kartı seçilen renkler kadar KOPYALAR (her kopya ayrı manuel kart: kendi fiyatı/stoğu/SKU'su, yayında değil →
 * İşlem Bekleyenler) ve hepsini kaynakla aynı renk grubuna koyar. Kaynak zaten bir gruptaysa yeni renkler o gruba eklenir.
 * İçerik (açıklama, görseller, kategori, marka, ölçüler, fiyat ayarları) kaynaktan kopyalanır; SEO başlık/açıklama/URL kopyalanmaz
 * (aynı metin iki sayfada olmasın). Bir hata olursa açılan kopyalar çöpe atılır.
 */
export async function duplicateAsColors(mscId: string, selfColor: string, items: ColorCopyInput[]):
  Promise<{ ok: true; created: { id: string; name: string }[]; push: ColorPushResult } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid || !isUuid(mscId)) return { ok: false, error: "Oturum yok." };
  const list = items.map((x) => ({ ...x, color: colorLabel(String(x.color ?? "")) })).filter((x) => x.color);
  if (!list.length) return { ok: false, error: "En az bir renk girin." };
  if (list.length > 20) return { ok: false, error: "Tek seferde en çok 20 renk eklenebilir." };
  const self = colorLabel(selfColor ?? "");
  if (!self) return { ok: false, error: "Bu ürünün rengini yazın." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc || msc.deletedAt) return { ok: false, error: "Kart bulunamadı." };
  if (msc.feedId || msc.sourceFeedProductId) return { ok: false, error: "Yalnız manuel (XML'siz) ürünler çoğaltılabilir." };

  const row = await getMscColorRow(tid, mscId);
  const groupKey = row && row.groupKey !== COLOR_NONE ? row.groupKey : null;
  const members = groupKey ? await listMscColorMembers(tid, groupKey) : [];
  const key = (c: string) => c.trim().toLocaleLowerCase("tr-TR");
  const taken = new Set([self, ...members.filter((m) => m.mscId !== mscId).map((m) => m.color)].map(key));
  for (const x of list) {
    if (taken.has(key(x.color))) return { ok: false, error: `"${x.color}" rengi bu grupta zaten var.` };
    taken.add(key(x.color));
  }
  if (members.length + (groupKey ? 0 : 1) + list.length > 30) return { ok: false, error: "Bir renk grubunda en çok 30 ürün olabilir." };
  const lim = await limitBlock(tid, "maxMscCards", () => countMscCards(tid), "satış kartı", list.length);
  if (lim) return { ok: false, error: lim };

  const num = (v: string | undefined, fb: string | null) => {
    if (v == null || String(v).trim() === "") return fb;
    const n = parseFloat(String(v).replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? String(n) : fb;
  };
  const plan = list.map((x) => ({
    ...x,
    name: colorCopyName(msc.name, self, x.color),
    sku: (x.sku ?? "").trim() || colorCopySku(msc.sku, x.color),
    barcode: (x.barcode ?? "").trim() || null,
  }));
  const codes = new Set<string>();
  for (const p of plan) {
    for (const c of [p.sku, p.barcode]) if (c) { if (codes.has(c)) return { ok: false, error: `"${c}" iki renkte aynı.` }; codes.add(c); }
    const dup = await findMscBySkuOrBarcode(tid, p.sku, p.barcode);
    if (dup) return { ok: false, error: `${p.color}: ${p.sku && dup.sku === p.sku ? `stok kodu "${p.sku}"` : `barkod "${p.barcode}"`} zaten "${dup.name}" ürününde kayıtlı.` };
  }

  const created: { id: string; name: string }[] = [];
  try {
    for (const p of plan) {
      const { id } = await createMasterStockCard(tid, {
        name: p.name, sku: p.sku, barcode: p.barcode, modelNo: msc.modelNo, brand: msc.brand, category: msc.category,
        shortDescription: msc.shortDescription, longDescription: msc.longDescription, published: false,
        listPrice: num(p.listPrice, msc.listPrice ?? null), costCurrency: msc.costCurrency, fxRate: msc.fxRate,
        discount1: msc.discount1, discount2: msc.discount2, discount3: msc.discount3, discount4: msc.discount4, discount5: msc.discount5,
        supplierMargin: msc.supplierMargin, marginValue: msc.marginValue, marginType: msc.marginType, vatRate: msc.vatRate, saleCurrency: msc.saleCurrency,
        askPriceWhenOutOfStock: msc.askPriceWhenOutOfStock, freeShipping: msc.freeShipping, contentOwner: msc.contentOwner,
        stock: Number.isFinite(p.stock) && (p.stock as number) >= 0 ? Math.floor(p.stock as number) : 0,
        minStock: msc.minStock, maxStock: msc.maxStock, orderIncrement: msc.orderIncrement, unit: msc.unit,
        weight: msc.weight, en: msc.en, boy: msc.boy, yukseklik: msc.yukseklik, extraShipping: msc.extraShipping, deliveryDays: msc.deliveryDays,
        images: [...(msc.images ?? [])], metaKeywords: [...(msc.metaKeywords ?? [])], customValues: { ...(msc.customValues ?? {}) },
      });
      created.push({ id, name: p.name });
    }
    const groupMembers = groupKey
      ? [...members.map((m) => ({ mscId: m.mscId, color: m.color, hex: m.hex })), ...created.map((c, i) => ({ mscId: c.id, color: plan[i].color, hex: plan[i].hex ?? null }))]
      : [{ mscId, color: self, hex: null }, ...created.map((c, i) => ({ mscId: c.id, color: plan[i].color, hex: plan[i].hex ?? null }))];
    const r = await saveMscColorGroup(tid, groupKey, groupMembers);
    return { ok: true, created, push: await pushSafe(tid, r.affected) };
  } catch (e) {
    if (created.length) await softDeleteMscs(tid, created.map((c) => c.id)).catch(() => {});
    return { ok: false, error: (e as Error).message || "Çoğaltılamadı." };
  }
}

/** Kartı otomatik eşleştirmeye döndür (gruptan çıkar / "katma" işaretini kaldır). */
export async function clearCardColor(mscId: string): Promise<{ ok: true; push: ColorPushResult } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid || !isUuid(mscId)) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, push: await pushSafe(tid, await clearMscColor(tid, mscId)) }; }
  catch (e) { return { ok: false, error: (e as Error).message || "Kaydedilemedi." }; }
}

/** Kartı renk eşleştirmesine katma (sitede renk kutucuğu hiç çıkmaz). */
export async function excludeCardColor(mscId: string): Promise<{ ok: true; push: ColorPushResult } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid || !isUuid(mscId)) return { ok: false, error: "Oturum yok." };
  try { return { ok: true, push: await pushSafe(tid, await excludeMscColor(tid, mscId)) }; }
  catch (e) { return { ok: false, error: (e as Error).message || "Kaydedilemedi." }; }
}

export async function deleteColorGroup(groupKey: string): Promise<{ ok: true; push: ColorPushResult } | { ok: false; error: string }> {
  const tid = await currentTenantId();
  if (!tid || !isUuid(groupKey)) return { ok: false, error: "Geçersiz grup." };
  try { return { ok: true, push: await pushSafe(tid, await deleteMscColorGroup(tid, groupKey)) }; }
  catch (e) { return { ok: false, error: (e as Error).message || "Silinemedi." }; }
}

export async function listColorGroups(q: { search: string; page: number; pageSize: number }): Promise<{ rows: MscColorGroupRow[]; total: number; excluded: number }> {
  const tid = await currentTenantId();
  if (!tid) return { rows: [], total: 0, excluded: 0 };
  return listMscColorGroups(tid, { search: q.search, page: Math.max(0, q.page), pageSize: Math.min(100, Math.max(10, q.pageSize)) });
}

export async function listColorExcluded() {
  const tid = await currentTenantId();
  if (!tid) return [];
  return listMscColorExcluded(tid);
}

export interface SeriesSuggestion { key: string; title: string; total: number; members: { mscId: string; name: string; sku: string | null; image: string | null; stock: number; code: string; color: string }[] }

/** Toplu öneri: "seri kodu + renk adı" kuralına uyan, henüz kaydı olmayan kart grupları (ör. "… Gövde 11s Rose Pink" / "… 03s Lemon"). */
export async function listSeriesSuggestions(): Promise<{ ok: boolean; error?: string; groups: SeriesSuggestion[] }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum yok.", groups: [] };
  try {
    const groups = seriesGroups(await listMscColorUngrouped(tid)).slice(0, 300);
    return {
      ok: true,
      groups: groups.map((g) => ({
        key: g.key, title: g.title, total: g.items.length,
        members: g.items.slice(0, 30).map((x) => ({ mscId: x.card.id, name: x.card.name, sku: x.card.sku, image: x.card.image, stock: x.card.stock, code: x.code, color: x.color })),
      })),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Okunamadı.", groups: [] };
  }
}

/* ───────────── Sitelerde görünüm (Pivomart ayarları; tek gerçek kaynak site) ───────────── */

export interface ColorSiteState {
  channelId: string; name: string; storeUrl: string;
  ok: boolean; error?: string;
  /** Pivomart etkin ve uzaktan yönetilebilir mi. */
  manageable: boolean; version: string | null;
  /** Tema renk seçeneklerini destekliyor mu (≥0.2.38: product.show_colors şemada). */
  supported: boolean;
  enabled: boolean; style: string;
}

export async function listColorSites(): Promise<{ channelId: string; name: string; storeUrl: string }[]> {
  const tid = await currentTenantId();
  if (!tid) return [];
  const r = await listChannelsPage(tid, { pageIndex: 0, pageSize: 200, kind: "site", purpose: "store" });
  return r.rows.filter((c) => c.type === "woocommerce" && c.status).map((c) => ({ channelId: c.id, name: c.name, storeUrl: c.storeUrl ?? "" }));
}

export async function getColorSiteState(channelId: string): Promise<ColorSiteState> {
  const s = await getPivomartState(channelId);
  const has = (p: string) => s.schema.some((t) => t.fields.some((f) => f.path === p));
  return {
    channelId, name: "", storeUrl: "",
    ok: s.ok, error: s.error,
    manageable: s.ok && s.active && s.manageable, version: s.version,
    supported: has("product.show_colors"),
    enabled: s.values["product.show_colors"] !== false,
    style: typeof s.values["product.color_style"] === "string" ? String(s.values["product.color_style"]) : "photo",
  };
}

export async function saveColorSiteSettings(channelId: string, v: { enabled: boolean; style: string }): Promise<{ ok: boolean; error?: string }> {
  const styles = ["photo", "photo_round", "photo_name", "dot", "name"];
  if (!styles.includes(v.style)) return { ok: false, error: "Geçersiz görünüm." };
  const r = await savePivomartSettings(channelId, { "product.show_colors": v.enabled, "product.color_style": v.style });
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

// ── Varyasyonlu ürün (0209): renk grubu sitede TEK ürün, renkler varyasyon ───────────────────────────────────────────
export interface VariableGroupState {
  ok: boolean; error?: string; suggestedTitle: string;
  sites: { channelId: string; name: string; storeUrl: string }[];
  parents: { channelId: string; channelName: string; storeUrl: string | null; wooProductId: number | null; title: string; updatedAt: string }[];
  /** Site başına ayrı (basit) ürün olarak yayında olan renkler → tek ürüne DÖNÜŞTÜRME gerekir (ana renk bunlardan seçilir). */
  separate: Record<string, { mscId: string; color: string; name: string; wooProductId: number }[]>;
  /** Site başına eklentinin eski adres yönlendirmesi (≥0.76.0) var mı; bilinmiyorsa yok. */
  redirects: Record<string, boolean>;
}

export async function getVariableGroupState(groupKey: string): Promise<VariableGroupState> {
  const empty: VariableGroupState = { ok: false, suggestedTitle: "", sites: [], parents: [], separate: {}, redirects: {} };
  const tid = await currentTenantId();
  if (!tid || !isUuid(groupKey)) return { ...empty, error: "Geçersiz grup." };
  try {
    const [members, parents, sites] = await Promise.all([listMscColorMembers(tid, groupKey), listVariantParents(tid, groupKey), listColorSites()]);
    const live = members.filter((m) => !m.deleted);
    const separate: VariableGroupState["separate"] = {};
    for (const m of live) {
      for (const pub of await listPublicationsForMsc(tid, m.mscId)) {
        if (pub.wooProductId && !pub.wooParentId && pub.status !== "removed") (separate[pub.channelId] ??= []).push({ mscId: m.mscId, color: m.color || m.name, name: m.name, wooProductId: pub.wooProductId });
      }
    }
    const redirects: Record<string, boolean> = {};
    for (const channelId of Object.keys(separate)) {
      const c = await getChannelCredentials(tid, channelId).catch(() => null);
      redirects[channelId] = c ? await vstRequest(c, "/status").then(async (r) => r.ok && !!((await r.json()) as { redirects_v1?: boolean }).redirects_v1).catch(() => false) : false;
    }
    const first = live[0];
    return {
      ok: true, sites, separate, redirects,
      suggestedTitle: parents[0]?.title || (first ? stripColorFromName(first.name, first.color) : ""),
      parents: parents.map((p) => ({ channelId: p.channelId, channelName: p.channelName, storeUrl: p.storeUrl, wooProductId: p.wooProductId, title: p.title, updatedAt: p.updatedAt.toISOString() })),
    };
  } catch (e) { return { ...empty, error: (e as Error).message || "Okunamadı." }; }
}

export async function publishColorGroupAsVariable(groupKey: string, channelId: string, title: string, convertFrom?: string | null):
  Promise<{ ok: boolean; error?: string; created?: number; updated?: number; retired?: number; warnings?: string[] }> {
  const tid = await currentTenantId();
  if (!tid || !isUuid(groupKey) || !isUuid(channelId) || (convertFrom && !isUuid(convertFrom))) return { ok: false, error: "Geçersiz istek." };
  try {
    const r = await publishVariableGroup(tid, groupKey, channelId, { title: title.slice(0, 200), ...(convertFrom ? { convertFrom } : {}) });
    return { ok: r.ok, error: r.error, created: r.created, updated: r.updated, retired: r.retired, warnings: r.warnings };
  } catch (e) { return { ok: false, error: (e as Error).message || "Yayınlanamadı." }; }
}
