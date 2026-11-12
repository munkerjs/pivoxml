"use server";
// Ürün Varyantları > Renk + Ürün detayı > Renk varyantları: elle renk grupları (msc_color_variants) ve sitelerdeki görünüm ayarı.
// Elle grubu olan kart sitede O grubu gösterir; kaydı olmayan kart Pivomart'ın addan otomatik eşleştirmesiyle çalışır;
// "katma" işaretli kart hiç eşleşmez. Değişiklik ilgili kartların yayında olduğu sitelere hemen yazılır (lib/colorVariants/push).
import {
  clearMscColor, deleteMscColorGroup, excludeMscColor, getMscColorRow, listChannelsPage, listMscColorCandidates, listMscColorExcluded,
  listMscColorGroups, listMscColorMembers, listMscColorUngrouped, saveMscColorGroup, COLOR_NONE, type MscColorGroupRow, type MscColorMember,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { guessColor, suggestSiblings } from "@/lib/colorVariants/match";
import { seriesGroups } from "@/lib/colorVariants/series";
import { pushMscColors, type ColorPushResult } from "@/lib/colorVariants/push";
import { getPivomartState, savePivomartSettings } from "../../channels/[id]/pivomartActions";

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const pushSafe = (tid: string, ids: string[]): Promise<ColorPushResult> =>
  pushMscColors(tid, ids).catch((e: Error) => ({ sites: 0, written: 0, failed: 1, errors: [e.message] }));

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
