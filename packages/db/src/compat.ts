// Uyumlu ürünler (0178): motor önerilerinin saklanması, onay akışı ve siteye yazılacak verinin hazırlanması.
// Öneri yenileme KARARLARI KORUR: onaylanan/reddedilen grup ve kalemler yeniden yazılmaz; yalnız karara bağlanmamış
// otomatik öneriler güncellenir/silinir. Elle eklenenler (source=manual) motor yenilemesinden etkilenmez.
import { and, asc, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";

export type CompatStatus = "suggested" | "approved" | "rejected";

export interface CompatSourceCard { id: string; name: string; sku: string | null; brand: string | null; category: string | null; description: string | null; stock: number | null }

/** Motor girdisi: çöpte olmayan tüm kartlar (ad + kısa/uzun açıklamanın ilk 600 karakteri). */
export async function listCompatSourceCards(tenantId: string): Promise<CompatSourceCard[]> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const rows = await tx.select({
      id: m.id, name: m.name, sku: m.sku, brand: m.brand, category: m.category, stock: m.stock,
      description: sql<string | null>`left(coalesce(${m.shortDescription}, '') || ' ' || regexp_replace(coalesce(${m.longDescription}, ''), '<[^>]+>', ' ', 'g'), 600)`,
    }).from(m).where(sql`${m.deletedAt} is null`).orderBy(asc(m.id)); // kararlı sıra: eşit puanda öneriler turdan tura değişmesin
    return rows as CompatSourceCard[];
  });
}

export interface CompatSuggestionInput {
  anchorId: string; kind: string; label: string; reverseLabel: string;
  items: { targetId: string; score: number; reason: string }[];
}

/** Motor sonucunu kaydet (kararlar korunur). Dönen: yeni grup / yeni kalem / silinen bayat öneri sayısı. */
export async function saveCompatSuggestions(tenantId: string, input: CompatSuggestionInput[]): Promise<{ groups: number; newGroups: number; newItems: number; removed: number }> {
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, it = schema.compatGroupItems;
    let newGroups = 0, newItems = 0, removed = 0;
    // Bu turda yazılan/dokunulan her öneri bu damgayı alır; damgası eski kalan karara bağlanmamış öneri bayattır.
    const runAt = new Date();
    const keep = new Set<string>();
    for (let i = 0; i < input.length; i += 500) {
      const chunk = input.slice(i, i + 500);
      const ins = await tx.insert(g).values(chunk.map((s) => ({ tenantId, anchorMscId: s.anchorId, kind: s.kind, label: s.label, reverseLabel: s.reverseLabel })))
        .onConflictDoNothing().returning({ id: g.id });
      newGroups += ins.length;
    }
    const groups = input.length ? await tx.select({ id: g.id, anchor: g.anchorMscId, kind: g.kind, status: g.status }).from(g)
      .where(and(eq(g.tenantId, tenantId), inArray(g.anchorMscId, [...new Set(input.map((s) => s.anchorId))]))) : [];
    const idOf = new Map(groups.map((r) => [`${r.anchor}|${r.kind}`, r.id]));
    const rejected = new Set(groups.filter((r) => r.status === "rejected").map((r) => r.id));
    const rows: (typeof it.$inferInsert)[] = [];
    for (const s of input) {
      const gid = idOf.get(`${s.anchorId}|${s.kind}`);
      if (!gid || rejected.has(gid)) continue; // reddedilen gruba yeni öneri eklenmez
      keep.add(gid);
      for (const m of s.items) rows.push({ groupId: gid, tenantId, targetMscId: m.targetId, score: m.score, reason: m.reason.slice(0, 200), updatedAt: runAt });
    }
    for (let i = 0; i < rows.length; i += 1000) {
      const res = await tx.insert(it).values(rows.slice(i, i + 1000))
        .onConflictDoUpdate({
          target: [it.groupId, it.targetMscId],
          set: { score: sql`excluded.score`, reason: sql`excluded.reason`, updatedAt: runAt },
          setWhere: sql`${it.status} = 'suggested' and ${it.source} = 'auto'`,
        })
        .returning({ created: sql<boolean>`(xmax = 0)` });
      newItems += res.filter((r) => r.created).length;
    }
    // Bayat öneriler: motorun artık önermediği, karara bağlanmamış otomatik kalemler silinir.
    const staleItems = await tx.execute(sql`
      delete from compat_group_items i
      where i.tenant_id = ${tenantId}::uuid and i.source = 'auto' and i.status = 'suggested' and i.updated_at < ${runAt.toISOString()}::timestamptz
      returning 1`);
    removed += (staleItems as unknown as unknown[]).length ?? 0;
    // Önerisi kalmamış, karara bağlanmamış otomatik gruplar silinir.
    await tx.execute(sql`
      delete from compat_groups g where g.tenant_id = ${tenantId}::uuid and g.source = 'auto' and g.status = 'suggested'
        and not exists (select 1 from compat_group_items i where i.group_id = g.id)`);
    return { groups: keep.size, newGroups, newItems, removed };
  });
}

export interface CompatGroupRow {
  id: string; anchorMscId: string; anchorName: string; anchorSku: string | null; anchorImage: string | null;
  kind: string; label: string; reverseLabel: string; status: CompatStatus; source: string;
  suggested: number; approved: number; rejected: number;
  pushedAt: Date | null; pushError: string | null; updatedAt: Date;
}
export interface CompatListQuery { pageIndex: number; pageSize: number; search?: string; status?: CompatStatus | "pending"; kind?: string; source?: "auto" | "ai" | "manual"; sort?: { id: string; desc: boolean } }

export async function listCompatGroups(tenantId: string, q: CompatListQuery): Promise<{ rows: CompatGroupRow[]; total: number; counts: Record<string, number> }> {
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, m = schema.masterStockCards;
    const cnt = (st: string) => sql<number>`(select count(*)::int from compat_group_items i where i.group_id = ${g.id} and i.status = ${st})`;
    const conds: SQL[] = [eq(g.tenantId, tenantId)];
    if (q.kind) conds.push(eq(g.kind, q.kind));
    // Kaynak: grubun açılış kaynağı ya da içinde o kaynaktan kalem bulunması (AI önerisi elle gruba da düşebilir).
    if (q.source) conds.push(sql`(${g.source} = ${q.source} or exists (select 1 from compat_group_items i where i.group_id = ${g.id} and i.source = ${q.source}))`);
    // "Bekleyen" = önerisi duran grup ya da onaylı grupta yeni (karara bağlanmamış) öneri.
    if (q.status === "pending") conds.push(sql`(${g.status} = 'suggested' or (${g.status} = 'approved' and exists (select 1 from compat_group_items i where i.group_id = ${g.id} and i.status = 'suggested')))`);
    else if (q.status) conds.push(eq(g.status, q.status));
    if (q.search?.trim()) {
      const s = `%${q.search.trim()}%`;
      conds.push(sql`(${m.name} ilike ${s} or ${m.sku} ilike ${s} or exists (select 1 from compat_group_items i join master_stock_cards t on t.id = i.target_msc_id where i.group_id = ${g.id} and (t.name ilike ${s} or t.sku ilike ${s})))`);
    }
    const where = and(...conds);
    const sortCol: Record<string, SQL> = {
      anchorName: sql`${m.name}`, kind: sql`${g.kind}`, status: sql`${g.status}`, suggested: cnt("suggested"), approved: cnt("approved"), updatedAt: sql`${g.updatedAt}`,
    };
    const col = sortCol[q.sort?.id ?? ""] ?? sql`${g.updatedAt}`;
    const order = q.sort?.desc === false ? asc(col) : desc(col);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(g).innerJoin(m, eq(m.id, g.anchorMscId)).where(where);
    const rows = await tx.select({
      id: g.id, anchorMscId: g.anchorMscId, anchorName: m.name, anchorSku: m.sku, anchorImage: sql<string | null>`${m.images}->>0`,
      kind: g.kind, label: g.label, reverseLabel: g.reverseLabel, status: g.status, source: g.source,
      suggested: cnt("suggested"), approved: cnt("approved"), rejected: cnt("rejected"),
      pushedAt: g.pushedAt, pushError: g.pushError, updatedAt: g.updatedAt,
    }).from(g).innerJoin(m, eq(m.id, g.anchorMscId)).where(where).orderBy(order, asc(g.id)).limit(q.pageSize).offset(q.pageIndex * q.pageSize);
    const countRows = await tx.execute(sql`
      select coalesce(sum(case when g.status = 'suggested' or exists (select 1 from compat_group_items i where i.group_id = g.id and i.status = 'suggested' and g.status = 'approved') then 1 else 0 end), 0)::int as pending,
             coalesce(sum(case when g.status = 'approved' then 1 else 0 end), 0)::int as approved,
             coalesce(sum(case when g.status = 'rejected' then 1 else 0 end), 0)::int as rejected,
             count(*)::int as all
      from compat_groups g where g.tenant_id = ${tenantId}::uuid`);
    const c0 = ((countRows as unknown as Record<string, number>[])[0] ?? {}) as Record<string, number>;
    return { rows: rows as CompatGroupRow[], total, counts: { pending: Number(c0.pending ?? 0), approved: Number(c0.approved ?? 0), rejected: Number(c0.rejected ?? 0), all: Number(c0.all ?? 0) } };
  });
}

export interface CompatItemRow { targetMscId: string; name: string; sku: string | null; image: string | null; stock: number; status: CompatStatus; source: string; score: number; reason: string | null }
export interface CompatGroupDetail { group: CompatGroupRow; items: CompatItemRow[] }

export async function getCompatGroup(tenantId: string, id: string): Promise<CompatGroupDetail | null> {
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, m = schema.masterStockCards, it = schema.compatGroupItems;
    const [row] = await tx.select({
      id: g.id, anchorMscId: g.anchorMscId, anchorName: m.name, anchorSku: m.sku, anchorImage: sql<string | null>`${m.images}->>0`,
      kind: g.kind, label: g.label, reverseLabel: g.reverseLabel, status: g.status, source: g.source,
      suggested: sql<number>`0`, approved: sql<number>`0`, rejected: sql<number>`0`,
      pushedAt: g.pushedAt, pushError: g.pushError, updatedAt: g.updatedAt,
    }).from(g).innerJoin(m, eq(m.id, g.anchorMscId)).where(and(eq(g.tenantId, tenantId), eq(g.id, id))).limit(1);
    if (!row) return null;
    const items = await tx.select({
      targetMscId: it.targetMscId, name: m.name, sku: m.sku, image: sql<string | null>`${m.images}->>0`, stock: m.stock,
      status: it.status, source: it.source, score: it.score, reason: it.reason,
    }).from(it).innerJoin(m, eq(m.id, it.targetMscId)).where(eq(it.groupId, id)).orderBy(desc(it.score), asc(m.name));
    return { group: row as CompatGroupRow, items: items as CompatItemRow[] };
  });
}

/** Grup kararı + başlıklar + kalem kararları (tek işlem). Grup onaylanınca belirtilmeyen ÖNERİLER de onaylanır
 *  (`approveSuggested`); reddedilince tüm öneriler reddedilir. */
export async function decideCompatGroup(tenantId: string, id: string, d: {
  status?: CompatStatus; label?: string; reverseLabel?: string; items?: { targetId: string; status: CompatStatus }[]; approveSuggested?: boolean; userId?: string | null;
}): Promise<{ anchorMscId: string } | null> {
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, it = schema.compatGroupItems;
    const [row] = await tx.select({ anchor: g.anchorMscId }).from(g).where(and(eq(g.tenantId, tenantId), eq(g.id, id))).for("update");
    if (!row) return null;
    for (const i of d.items ?? []) {
      await tx.update(it).set({ status: i.status, updatedAt: new Date() }).where(and(eq(it.groupId, id), eq(it.targetMscId, i.targetId)));
    }
    if (d.status === "approved" && d.approveSuggested !== false) {
      await tx.update(it).set({ status: "approved", updatedAt: new Date() }).where(and(eq(it.groupId, id), eq(it.status, "suggested")));
    }
    if (d.status === "rejected") {
      await tx.update(it).set({ status: "rejected", updatedAt: new Date() }).where(and(eq(it.groupId, id), eq(it.status, "suggested")));
    }
    const patch: Partial<typeof g.$inferInsert> = { updatedAt: new Date() };
    if (d.status) { patch.status = d.status; patch.decidedAt = new Date(); patch.decidedBy = d.userId ?? null; }
    if (d.label !== undefined) patch.label = d.label.trim().slice(0, 80);
    if (d.reverseLabel !== undefined) patch.reverseLabel = d.reverseLabel.trim().slice(0, 80);
    await tx.update(g).set(patch).where(eq(g.id, id));
    return { anchorMscId: row.anchor };
  });
}

/** Elle grup (ya da var olana elle kalem): kalemler onaylı + source=manual; grup onaylı olur. */
/** `approveGroup`: grup onaylı olsun (Elle grup ekranı). Var olan öneri grubuna "ürün ekle" grubu onaylamaz — önerileri
 *  hâlâ beklerken grup onaylı görünmesin. `setLabels`: çakışmada başlıklar da güncellensin (Elle grup ekranında girilen). */
export async function upsertManualCompatGroup(tenantId: string, d: { anchorId: string; kind: string; label: string; reverseLabel: string; targetIds: string[]; userId?: string | null; approveGroup?: boolean; setLabels?: boolean }): Promise<{ id: string }> {
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, it = schema.compatGroupItems, m = schema.masterStockCards;
    const targets = [...new Set(d.targetIds)].filter((t) => t !== d.anchorId);
    // Kartlar bu hesaba ait ve çöpte değil mi (FK RLS'i atlar; başka hesabın kart id'si yazılamasın).
    const ids = [d.anchorId, ...targets];
    const own = await tx.select({ id: m.id }).from(m).where(and(eq(m.tenantId, tenantId), inArray(m.id, ids), sql`${m.deletedAt} is null`));
    if (own.length !== ids.length) throw new Error("Seçilen ürünlerden biri bulunamadı ya da çöpte.");
    const approve = d.approveGroup !== false;
    const onConflict: Partial<typeof g.$inferInsert> = { updatedAt: new Date() };
    if (approve) Object.assign(onConflict, { status: "approved", decidedAt: new Date(), decidedBy: d.userId ?? null });
    if (d.setLabels) Object.assign(onConflict, { label: d.label.slice(0, 80), reverseLabel: d.reverseLabel.slice(0, 80) });
    const [row] = await tx.insert(g).values({ tenantId, anchorMscId: d.anchorId, kind: d.kind, label: d.label.slice(0, 80), reverseLabel: d.reverseLabel.slice(0, 80), status: "approved", source: "manual", decidedAt: new Date(), decidedBy: d.userId ?? null })
      .onConflictDoUpdate({ target: [g.tenantId, g.anchorMscId, g.kind], set: onConflict })
      .returning({ id: g.id });
    if (targets.length) {
      await tx.insert(it).values(targets.map((t) => ({ groupId: row.id, tenantId, targetMscId: t, status: "approved", source: "manual", score: 10, reason: "Elle eklendi" })))
        .onConflictDoUpdate({ target: [it.groupId, it.targetMscId], set: { status: "approved", updatedAt: new Date() } });
    }
    return { id: row.id };
  });
}

export interface CompatPushTarget {
  anchorMscId: string;
  /** Pivomart `_pm_related` grupları (yalnız onaylı grup + onaylı kalem; SKU'su olan hedefler). */
  groups: { kind: string; label: string; reverseLabel: string; skus: string[]; targetIds: string[] }[];
  /** Ürünün yayında olduğu aktif WooCommerce siteleri + o sitedeki hedef ürün kimlikleri (SKU'su sitede farklı olsa da
   *  tema `ids` ile bulur). */
  sites: { channelId: string; wooProductId: number; targetWoo: Record<string, number> }[];
}

/** Siteye yazılacak veri: verilen anchor'lar için onaylı gruplar + yayın yerleri. */
export async function compatPushTargets(tenantId: string, anchorIds: string[]): Promise<CompatPushTarget[]> {
  if (!anchorIds.length) return [];
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, it = schema.compatGroupItems, m = schema.masterStockCards, p = schema.mscPublications, ch = schema.channels;
    const groups = await tx.select({ id: g.id, anchor: g.anchorMscId, kind: g.kind, label: g.label, reverseLabel: g.reverseLabel })
      .from(g).where(and(eq(g.tenantId, tenantId), inArray(g.anchorMscId, anchorIds), eq(g.status, "approved"))).orderBy(asc(g.kind));
    const items = groups.length ? await tx.select({ groupId: it.groupId, sku: m.sku, target: it.targetMscId })
      .from(it).innerJoin(m, eq(m.id, it.targetMscId))
      .where(and(inArray(it.groupId, groups.map((x) => x.id)), eq(it.status, "approved"), sql`${m.deletedAt} is null`))
      .orderBy(desc(it.score), asc(m.name), asc(it.targetMscId)) : [];
    const live = and(isNotNull(p.wooProductId), eq(ch.type, "woocommerce"), eq(ch.status, true), sql`${p.status} <> 'removed'`);
    const sites = await tx.select({ msc: p.mscId, channelId: p.channelId, woo: p.wooProductId })
      .from(p).innerJoin(ch, eq(ch.id, p.channelId)).where(and(inArray(p.mscId, anchorIds), live));
    const targetIds = [...new Set(items.map((i) => i.target))];
    const tpubs = targetIds.length ? await tx.select({ msc: p.mscId, channelId: p.channelId, woo: p.wooProductId })
      .from(p).innerJoin(ch, eq(ch.id, p.channelId)).where(and(inArray(p.mscId, targetIds), live)) : [];
    return anchorIds.map((a) => ({
      anchorMscId: a,
      groups: groups.filter((x) => x.anchor === a).map((x) => {
        const mine = items.filter((i) => i.groupId === x.id);
        return {
          kind: x.kind, label: x.label, reverseLabel: x.reverseLabel,
          skus: [...new Set(mine.map((i) => String(i.sku ?? "").trim()).filter(Boolean))],
          targetIds: [...new Set(mine.map((i) => i.target))],
        };
      }).filter((x) => x.targetIds.length),
      sites: sites.filter((s) => s.msc === a).map((s) => ({
        channelId: s.channelId, wooProductId: Number(s.woo),
        targetWoo: Object.fromEntries(tpubs.filter((t) => t.channelId === s.channelId).map((t) => [t.msc, Number(t.woo)])),
      })),
    }));
  });
}

/** Siteye yazım sonucu (anchor'ın tüm gruplarına). */
export async function markCompatPushed(tenantId: string, anchorId: string, error: string | null): Promise<void> {
  await withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups;
    await tx.update(g).set(error ? { pushError: error.slice(0, 500) } : { pushedAt: new Date(), pushError: null })
      .where(and(eq(g.tenantId, tenantId), eq(g.anchorMscId, anchorId)));
  });
}

/** Siteye gönderilmesi gereken anchor'lar: onaylı grubu olan ya da daha önce gönderilmiş (silme de yazılmalı). */
export async function listCompatAnchorsForPush(tenantId: string, onlyStale = false): Promise<string[]> {
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups;
    const rows = await tx.selectDistinct({ a: g.anchorMscId }).from(g).where(and(eq(g.tenantId, tenantId),
      sql`(${g.status} = 'approved' or ${g.pushedAt} is not null)`,
      // Bayat: hiç gönderilmemiş, sonradan değişmiş, hata almış ya da ürün gönderimden SONRA yeni bir sitede yayınlanmış.
      onlyStale ? sql`(${g.pushedAt} is null or ${g.pushedAt} < ${g.updatedAt} or ${g.pushError} is not null
        or exists (select 1 from msc_publications p where p.msc_id = ${g.anchorMscId} and p.woo_product_id is not null
                   and greatest(p.created_at, coalesce(p.last_published_at, p.created_at)) > ${g.pushedAt}))` : undefined));
    return rows.map((r) => r.a);
  });
}

/** (anchor, tür) grubundaki bir hedefi reddet — ürün detayında iki yönlü kaldırma (ters grup). Grup yoksa false. */
export async function rejectCompatItem(tenantId: string, d: { anchorId: string; kind: string; targetId: string }): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, it = schema.compatGroupItems;
    const [row] = await tx.select({ id: g.id }).from(g).where(and(eq(g.tenantId, tenantId), eq(g.anchorMscId, d.anchorId), eq(g.kind, d.kind))).limit(1);
    if (!row) return false;
    const r = await tx.update(it).set({ status: "rejected", updatedAt: new Date() }).where(and(eq(it.groupId, row.id), eq(it.targetMscId, d.targetId))).returning({ id: it.groupId });
    if (r.length) await tx.update(g).set({ updatedAt: new Date() }).where(eq(g.id, row.id));
    return r.length > 0;
  });
}

/** Ürün detayı: kartın anchor ya da hedef olduğu onaylı/öneri ilişkileri. */
export async function listCompatForCard(tenantId: string, mscId: string): Promise<{ groupId: string; role: "anchor" | "target"; kind: string; label: string; status: CompatStatus; otherId: string; otherName: string; otherSku: string | null; itemStatus: CompatStatus }[]> {
  return withTenant(tenantId, async (tx) => {
    const r = await tx.execute(sql`
      select g.id as "groupId", 'anchor' as role, g.kind, g.label, g.status, t.id as "otherId", t.name as "otherName", t.sku as "otherSku", i.status as "itemStatus"
        from compat_groups g join compat_group_items i on i.group_id = g.id join master_stock_cards t on t.id = i.target_msc_id
       where g.tenant_id = ${tenantId}::uuid and g.anchor_msc_id = ${mscId}::uuid and i.status <> 'rejected' and g.status <> 'rejected'
      union all
      select g.id, 'target', g.kind, g.reverse_label, g.status, a.id, a.name, a.sku, i.status
        from compat_group_items i join compat_groups g on g.id = i.group_id join master_stock_cards a on a.id = g.anchor_msc_id
       where g.tenant_id = ${tenantId}::uuid and i.target_msc_id = ${mscId}::uuid and i.status <> 'rejected' and g.status <> 'rejected'
      order by 2, 3, 7 limit 300`);
    return r as unknown as Awaited<ReturnType<typeof listCompatForCard>>;
  });
}

/** Verilen anchor'ların (tür bazında) grupları + kararı "ret" olmayan kalemleri — kopyalama ("şu ürünlere de ekle") için. */
export async function listCompatGroupsByAnchors(tenantId: string, anchorIds: string[], kind: string): Promise<{ id: string; anchorMscId: string; label: string; reverseLabel: string; status: CompatStatus; targetIds: string[] }[]> {
  if (!anchorIds.length) return [];
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, it = schema.compatGroupItems;
    const groups = await tx.select({ id: g.id, anchorMscId: g.anchorMscId, label: g.label, reverseLabel: g.reverseLabel, status: g.status })
      .from(g).where(and(eq(g.tenantId, tenantId), inArray(g.anchorMscId, anchorIds), eq(g.kind, kind)));
    const items = groups.length ? await tx.select({ groupId: it.groupId, target: it.targetMscId }).from(it)
      .where(and(inArray(it.groupId, groups.map((x) => x.id)), sql`${it.status} <> 'rejected'`)) : [];
    return groups.map((x) => ({ ...x, status: x.status as CompatStatus, targetIds: items.filter((i) => i.groupId === x.id).map((i) => i.target) }));
  });
}

/**
 * Mağaza Kurucu: verilen kartlardan onaylı uyumlu ürün grubu olan ana ürünler + o gruplardaki onaylı uyumlu ürünlerden
 * bu kart kümesinde OLMAYANLAR (sitede görünmezler — kullanıcıya "mağazaya ekleyin" diye gösterilir).
 */
export async function compatAnchorsAmong(tenantId: string, mscIds: string[]): Promise<{ anchors: string[]; targets: number; missing: { id: string; name: string; sku: string | null }[] }> {
  if (!mscIds.length) return { anchors: [], targets: 0, missing: [] };
  return withTenant(tenantId, async (tx) => {
    const g = schema.compatGroups, it = schema.compatGroupItems, m = schema.masterStockCards;
    const rows = await tx.select({ anchor: g.anchorMscId, target: it.targetMscId, name: m.name, sku: m.sku })
      .from(g).innerJoin(it, eq(it.groupId, g.id)).innerJoin(m, eq(m.id, it.targetMscId))
      .where(and(eq(g.tenantId, tenantId), eq(g.status, "approved"), eq(it.status, "approved"), inArray(g.anchorMscId, mscIds), sql`${m.deletedAt} is null`));
    const have = new Set(mscIds);
    const missing = new Map<string, { id: string; name: string; sku: string | null }>();
    for (const r of rows) if (!have.has(r.target)) missing.set(r.target, { id: r.target, name: r.name, sku: r.sku });
    return { anchors: [...new Set(rows.map((r) => r.anchor))], targets: new Set(rows.map((r) => r.target)).size, missing: [...missing.values()] };
  });
}
