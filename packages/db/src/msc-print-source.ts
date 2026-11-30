// Baskılı ürün kaynağı + baskı dosyaları (master_stock_cards.print_source, 0211). Yalnız panel bilgisi — siteye gitmez.
import { and, eq, inArray, sql } from "drizzle-orm";
import { withTenant } from "./client";
import * as schema from "./schema";
import type { MscPrintSource, MscPrintFileRef } from "./schema/feeds";

export type { MscPrintSource, MscPrintFileRef };

export async function setMscPrintSource(tenantId: string, mscId: string, src: MscPrintSource | null): Promise<void> {
  await withTenant(tenantId, (tx) => tx.update(schema.masterStockCards).set({ printSource: src }).where(eq(schema.masterStockCards.id, mscId)));
}

export async function getMscPrintSource(tenantId: string, mscId: string): Promise<MscPrintSource | null> {
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.select({ p: schema.masterStockCards.printSource }).from(schema.masterStockCards).where(eq(schema.masterStockCards.id, mscId)).limit(1);
    return r?.p ?? null;
  });
}

/** Dosyayı atomik olarak ekler (kaynak yoksa boş kaynak açılır → kart "baskılı" sayılır). En çok `max` dosya; doluysa false. */
export async function addMscPrintFile(tenantId: string, mscId: string, file: MscPrintFileRef, max = 10): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const base = sql`coalesce(${m.printSource}, jsonb_build_object('url','','site','manual','license','','commercial','unknown','at',${new Date().toISOString()}::text))`;
    const rows = await tx.update(m)
      .set({ printSource: sql`${base} || jsonb_build_object('files', coalesce(${m.printSource}->'files', '[]'::jsonb) || ${JSON.stringify([file])}::jsonb)` })
      .where(and(eq(m.id, mscId), sql`coalesce(jsonb_array_length(${m.printSource}->'files'), 0) < ${max}`))
      .returning({ id: m.id });
    return rows.length > 0;
  });
}

/** Dosya kaydını siler; silinen kaydı döndürür (diskten silmek çağıranın işi). */
export async function removeMscPrintFile(tenantId: string, mscId: string, fileId: string): Promise<MscPrintFileRef | null> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const [r] = await tx.select({ p: m.printSource }).from(m).where(eq(m.id, mscId)).limit(1).for("update");
    const files = r?.p?.files ?? [];
    const hit = files.find((f) => f.id === fileId);
    if (!r?.p || !hit) return null;
    await tx.update(m).set({ printSource: { ...r.p, files: files.filter((f) => f.id !== fileId) } }).where(eq(m.id, mscId));
    return hit;
  });
}

/** İmzalı indirme ucu için: dosya bu tenant'ın bir kartında kayıtlı mı (ad + uzantı). */
export async function findTenantPrintFile(tenantId: string, fileId: string): Promise<MscPrintFileRef | null> {
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const [r] = await tx.select({ f: sql<MscPrintFileRef | null>`(select x from jsonb_array_elements(${m.printSource}->'files') x where x->>'id' = ${fileId} limit 1)` })
      .from(m).where(sql`${m.printSource}->'files' @> ${JSON.stringify([{ id: fileId }])}::jsonb`).limit(1);
    return r?.f ?? null;
  });
}

/** Birden çok kartın baskı bilgisi (sipariş detayı). Yalnız print_source dolu kartlar döner. */
export async function getMscPrintSources(tenantId: string, mscIds: string[]): Promise<Record<string, MscPrintSource>> {
  const ids = [...new Set(mscIds.filter(Boolean))].slice(0, 200);
  if (!ids.length) return {};
  return withTenant(tenantId, async (tx) => {
    const m = schema.masterStockCards;
    const rows = await tx.select({ id: m.id, p: m.printSource }).from(m)
      .where(and(inArray(m.id, ids), sql`${m.printSource} is not null`));
    return Object.fromEntries(rows.filter((r) => r.p).map((r) => [r.id, r.p as MscPrintSource]));
  });
}
