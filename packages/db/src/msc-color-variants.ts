// Renk varyantları (0196): ELLE kurulan renk grupları. Kart başına en çok bir kayıt; group_key ortak = aynı ürünün renkleri,
// "none" = kartı renk eşleştirmesine katma. Kaydı olmayan kart sitede temanın addan otomatik eşleştirmesiyle çalışır.
// Siteye yazım web lib/colorVariants/push.ts (Woo meta _pm_color_group/_pm_color/_pm_color_hex); yayında publishOne da yazar.
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export const COLOR_NONE = "none";
const MAX_MEMBERS = 30;

export interface MscColorRow { mscId: string; groupKey: string; color: string; hex: string | null; pos: number }
export interface MscColorMember { mscId: string; name: string; sku: string | null; brand: string | null; image: string | null; stock: number; color: string; hex: string | null; pos: number; deleted: boolean }
export interface MscColorCard { id: string; name: string; sku: string | null; brand: string | null; category: string | null; image: string | null; stock: number; groupKey: string | null }

const cleanHex = (h: string | null | undefined): string | null => {
  const v = String(h ?? "").trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
};

/** Kartın kaydı (yoksa null). */
export async function getMscColorRow(tenantId: string, mscId: string): Promise<MscColorRow | null> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants;
    const [r] = await tx.select({ mscId: t.mscId, groupKey: t.groupKey, color: t.color, hex: t.hex, pos: t.pos }).from(t)
      .where(and(eq(t.tenantId, tenantId), eq(t.mscId, mscId))).limit(1);
    return r ?? null;
  });
}

/** Grubun üyeleri (sıralı). */
export async function listMscColorMembers(tenantId: string, groupKey: string): Promise<MscColorMember[]> {
  if (!groupKey || groupKey === COLOR_NONE) return [];
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants, m = schema.masterStockCards;
    const rows = await tx.select({
      mscId: t.mscId, name: m.name, sku: m.sku, brand: m.brand, images: m.images, stock: m.stock, color: t.color, hex: t.hex, pos: t.pos, deletedAt: m.deletedAt,
    }).from(t).innerJoin(m, eq(m.id, t.mscId))
      .where(and(eq(t.tenantId, tenantId), eq(t.groupKey, groupKey))).orderBy(asc(t.pos), asc(t.color));
    return rows.map((r) => ({ mscId: r.mscId, name: r.name, sku: r.sku, brand: r.brand, image: (r.images ?? []).find(Boolean) ?? null, stock: r.stock, color: r.color, hex: r.hex, pos: r.pos, deleted: !!r.deletedAt }));
  });
}

/**
 * Grubu kaydet (yeni grup: groupKey null). Üye listesi grubun TAMAMIDIR: listede olmayan eski üyeler gruptan çıkar; başka
 * gruptaki ya da "katma" işaretli kart bu gruba taşınır. Dönüş: siteye yeniden yazılması gereken kartlar (eski + yeni üyeler).
 */
export async function saveMscColorGroup(tenantId: string, groupKey: string | null, members: { mscId: string; color: string; hex?: string | null }[]):
  Promise<{ groupKey: string; affected: string[] }> {
  const list = members.filter((m, i, a) => m.mscId && a.findIndex((x) => x.mscId === m.mscId) === i).slice(0, MAX_MEMBERS);
  if (list.length < 2) throw new Error("Renk grubu için en az 2 ürün gerekir.");
  for (const m of list) if (!m.color.trim()) throw new Error("Her ürünün rengini yazın.");
  const colors = list.map((m) => m.color.trim().toLocaleLowerCase("tr-TR"));
  if (new Set(colors).size !== colors.length) throw new Error("Aynı grupta iki ürün aynı renk olamaz.");
  const key = groupKey && groupKey !== COLOR_NONE ? groupKey : randomUUID();
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants;
    const old = await tx.select({ mscId: t.mscId }).from(t).where(and(eq(t.tenantId, tenantId), eq(t.groupKey, key)));
    const ids = list.map((m) => m.mscId);
    const gone = old.map((o) => o.mscId).filter((id) => !ids.includes(id));
    if (gone.length) await tx.delete(t).where(and(eq(t.tenantId, tenantId), inArray(t.mscId, gone)));
    for (const [i, m] of list.entries()) {
      const v = { groupKey: key, color: m.color.trim().slice(0, 60), hex: cleanHex(m.hex), pos: i, updatedAt: new Date() };
      await tx.insert(t).values({ mscId: m.mscId, tenantId, ...v }).onConflictDoUpdate({ target: t.mscId, set: v });
    }
    return { groupKey: key, affected: [...new Set([...gone, ...ids])] };
  });
}

/** Kartı gruptan çıkar ya da "katma" işaretini kaldır (kart otomatik eşleştirmeye döner). Dönüş: grupta kalan üyeler (onlar da yeniden yazılır). */
export async function clearMscColor(tenantId: string, mscId: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants;
    const [r] = await tx.select({ groupKey: t.groupKey }).from(t).where(and(eq(t.tenantId, tenantId), eq(t.mscId, mscId))).limit(1);
    if (!r) return [mscId];
    await tx.delete(t).where(and(eq(t.tenantId, tenantId), eq(t.mscId, mscId)));
    if (r.groupKey === COLOR_NONE) return [mscId];
    const rest = await tx.select({ mscId: t.mscId }).from(t).where(and(eq(t.tenantId, tenantId), eq(t.groupKey, r.groupKey)));
    // Tek üye kalan grup anlamsız: o da otomatik eşleştirmeye döner.
    if (rest.length < 2) await tx.delete(t).where(and(eq(t.tenantId, tenantId), eq(t.groupKey, r.groupKey)));
    return [mscId, ...rest.map((x) => x.mscId)];
  });
}

/** "Bu kartı renk eşleştirmesine katma" (gruptaysa gruptan çıkar). Dönüş: yeniden yazılacak kartlar. */
export async function excludeMscColor(tenantId: string, mscId: string): Promise<string[]> {
  const touched = await clearMscColor(tenantId, mscId);
  await withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants;
    await tx.insert(t).values({ mscId, tenantId, groupKey: COLOR_NONE, color: "", hex: null, pos: 0 })
      .onConflictDoUpdate({ target: t.mscId, set: { groupKey: COLOR_NONE, color: "", hex: null, pos: 0, updatedAt: new Date() } });
  });
  return touched;
}

/** Grubu tamamen sil. Dönüş: üyeleri. */
export async function deleteMscColorGroup(tenantId: string, groupKey: string): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants;
    const rows = await tx.delete(t).where(and(eq(t.tenantId, tenantId), eq(t.groupKey, groupKey))).returning({ mscId: t.mscId });
    return rows.map((r) => r.mscId);
  });
}

export interface MscColorGroupRow { groupKey: string; updatedAt: string; members: MscColorMember[] }

/** Ürün Varyantları > Renk: elle gruplar (ada/renge göre arama) + "katma" işaretli kartlar sayısı. */
export async function listMscColorGroups(tenantId: string, q: { search?: string; page: number; pageSize: number }):
  Promise<{ rows: MscColorGroupRow[]; total: number; excluded: number }> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants, m = schema.masterStockCards;
    const s = (q.search ?? "").trim();
    const like = `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const match = s
      ? sql`and ${t.groupKey} in (select c.group_key from msc_color_variants c join master_stock_cards mm on mm.id = c.msc_id where c.tenant_id = ${tenantId} and (mm.name ilike ${like} or mm.sku ilike ${like} or c.color ilike ${like}))`
      : sql``;
    const keys = await tx.execute<{ group_key: string; updated: string; total: number }>(sql`
      select ${t.groupKey} as group_key, max(${t.updatedAt})::text as updated, count(*) over ()::int as total
      from ${t} where ${t.tenantId} = ${tenantId} and ${t.groupKey} <> ${COLOR_NONE} ${match}
      group by ${t.groupKey} order by max(${t.updatedAt}) desc
      limit ${q.pageSize} offset ${q.page * q.pageSize}`);
    const list = Array.from(keys as unknown as { group_key: string; updated: string; total: number }[]);
    const [ex] = await tx.select({ n: sql<number>`count(*)::int` }).from(t).where(and(eq(t.tenantId, tenantId), eq(t.groupKey, COLOR_NONE)));
    if (!list.length) return { rows: [], total: 0, excluded: ex?.n ?? 0 };
    const mem = await tx.select({
      groupKey: t.groupKey, mscId: t.mscId, name: m.name, sku: m.sku, brand: m.brand, images: m.images, stock: m.stock, color: t.color, hex: t.hex, pos: t.pos, deletedAt: m.deletedAt,
    }).from(t).innerJoin(m, eq(m.id, t.mscId))
      .where(and(eq(t.tenantId, tenantId), inArray(t.groupKey, list.map((k) => k.group_key)))).orderBy(asc(t.pos), asc(t.color));
    return {
      total: Number(list[0].total),
      excluded: ex?.n ?? 0,
      rows: list.map((k) => ({
        groupKey: k.group_key,
        updatedAt: k.updated,
        members: mem.filter((x) => x.groupKey === k.group_key).map((r) => ({ mscId: r.mscId, name: r.name, sku: r.sku, brand: r.brand, image: (r.images ?? []).find(Boolean) ?? null, stock: r.stock, color: r.color, hex: r.hex, pos: r.pos, deleted: !!r.deletedAt })),
      })),
    };
  });
}

/** "Katma" işaretli kartlar. */
export async function listMscColorExcluded(tenantId: string): Promise<{ mscId: string; name: string; sku: string | null; image: string | null }[]> {
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants, m = schema.masterStockCards;
    const rows = await tx.select({ mscId: t.mscId, name: m.name, sku: m.sku, images: m.images }).from(t).innerJoin(m, eq(m.id, t.mscId))
      .where(and(eq(t.tenantId, tenantId), eq(t.groupKey, COLOR_NONE))).orderBy(desc(t.updatedAt)).limit(500);
    return rows.map((r) => ({ mscId: r.mscId, name: r.name, sku: r.sku, image: (r.images ?? []).find(Boolean) ?? null }));
  });
}

/** Öneri için aday kartlar: aynı marka (marka yoksa adın ilk kelimesi aynı), çöpte olmayan; en çok 3000. */
export async function listMscColorCandidates(tenantId: string, mscId: string): Promise<{ self: MscColorCard | null; cards: MscColorCard[] }> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards, t = schema.mscColorVariants;
    const cols = { id: m.id, name: m.name, sku: m.sku, brand: m.brand, category: m.category, images: m.images, stock: m.stock, groupKey: t.groupKey };
    const [me] = await tx.select(cols).from(m).leftJoin(t, eq(t.mscId, m.id)).where(and(eq(m.tenantId, tenantId), eq(m.id, mscId))).limit(1);
    if (!me) return { self: null, cards: [] };
    const brand = (me.brand ?? "").trim();
    const first = me.name.trim().split(/\s+/)[0] ?? "";
    const scope = brand
      ? sql`lower(${m.brand}) = lower(${brand})`
      : sql`(${m.brand} is null or ${m.brand} = '') and ${m.name} ilike ${`${first.replace(/[\\%_]/g, (c) => `\\${c}`)} %`}`;
    const rows = await tx.select(cols).from(m).leftJoin(t, eq(t.mscId, m.id))
      .where(and(eq(m.tenantId, tenantId), sql`${m.deletedAt} is null`, sql`${m.id} <> ${mscId}`, scope)).limit(3000);
    const map = (r: typeof me): MscColorCard => ({ id: r.id, name: r.name, sku: r.sku, brand: r.brand, category: r.category, image: (r.images ?? []).find(Boolean) ?? null, stock: r.stock, groupKey: r.groupKey ?? null });
    return { self: map(me), cards: rows.map(map) };
  });
}

export interface MscColorPushTarget { mscId: string; row: MscColorRow | null; sites: { channelId: string; wooProductId: number }[] }

/** Siteye yazım hedefleri: kartın kaydı + yayında olduğu WooCommerce siteleri. */
export async function mscColorPushTargets(tenantId: string, mscIds: string[]): Promise<MscColorPushTarget[]> {
  const ids = [...new Set(mscIds)].filter(Boolean);
  if (!ids.length) return [];
  return withTenant(tenantId, async (tx) => {
    const t = schema.mscColorVariants, p = schema.mscPublications, ch = schema.channels;
    const rows = await tx.select({ mscId: t.mscId, groupKey: t.groupKey, color: t.color, hex: t.hex, pos: t.pos }).from(t)
      .where(and(eq(t.tenantId, tenantId), inArray(t.mscId, ids)));
    // Varyasyonlu ürünün renkleri (woo_parent_id dolu, 0209) hariç: renk orada varyasyon niteliğidir, _pm_color_* yazılmaz.
    const live = and(isNotNull(p.wooProductId), isNull(p.wooParentId), eq(ch.type, "woocommerce"), eq(ch.status, true), sql`${p.status} <> 'removed'`);
    const sites = await tx.select({ msc: p.mscId, channelId: p.channelId, woo: p.wooProductId })
      .from(p).innerJoin(ch, eq(ch.id, p.channelId)).where(and(inArray(p.mscId, ids), live));
    return ids.map((id) => ({
      mscId: id,
      row: rows.find((r) => r.mscId === id) ?? null,
      sites: sites.filter((s) => s.msc === id).map((s) => ({ channelId: s.channelId, wooProductId: Number(s.woo) })),
    }));
  });
}

/** Toplu öneri (seri kodu + renk adı) için: kaydı OLMAYAN, çöpte olmayan ve adında rakam geçen kartlar; en çok 30000. */
export async function listMscColorUngrouped(tenantId: string): Promise<MscColorCard[]> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards, t = schema.mscColorVariants;
    const rows = await tx.select({ id: m.id, name: m.name, sku: m.sku, brand: m.brand, category: m.category, images: m.images, stock: m.stock })
      .from(m).leftJoin(t, eq(t.mscId, m.id))
      .where(and(eq(m.tenantId, tenantId), sql`${m.deletedAt} is null`, sql`${t.mscId} is null`, sql`${m.name} ~ '[0-9]'`)).limit(30000);
    return rows.map((r) => ({ id: r.id, name: r.name, sku: r.sku, brand: r.brand, category: r.category, image: (r.images ?? []).find(Boolean) ?? null, stock: r.stock, groupKey: null }));
  });
}
