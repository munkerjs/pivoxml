import {
  and,
  eq,
  inArray,
  or,
  sql,
  desc,
  asc,
  getTableColumns,
} from "drizzle-orm";
import { withTenant, getDb, type Database } from "./client";
import * as s from "./schema";
import type { OrderUpsertInput } from "./order-pool";
import type { OrderStockContext } from "./manual-stock";
import {
  planExcelDebit,
  excelSnapshotBaseline,
  excelOrderInWindow,
  validateExcelSelection,
} from "./excel-management-plan";
import { shouldDebitOrderStock } from "./manual-stock-plan";
export type ExcelProfileRow = typeof s.excelProfiles.$inferSelect;
export type ExcelOfferRow = typeof s.excelOffers.$inferSelect;
export type ExcelImportRow = typeof s.excelImports.$inferSelect;
export interface ExcelApprovedRow {
  rowId: string;
  sourceKey: string;
  mscId: string;
  name: string;
  sku: string;
  barcode: string;
  action: string;
  included: boolean;
  errors: string[];
  sourceStock: number;
  safetyStock: number;
  quota: number;
  cost: number;
  vat: number;
  currency: string;
  minimum: number;
  pricing: Record<string, unknown>;
}
export interface ExcelStoredPreview {
  rows: ExcelApprovedRow[];
  mapping: Record<string, string>;
  generatedAt: string;
}
const liveStates = ["active", "confirmation"];
const managedStates = ["active", "confirmation", "exhausted", "ended"];
const nextOfferRevision = sql`greatest(clock_timestamp(), ${s.excelOffers.updatedAt} + interval '1 millisecond')`;
async function pending(tx: Database, mscId: string, channelId: string) {
  await tx
    .update(s.mscPublications)
    .set({
      pendingAt: sql`greatest(clock_timestamp(), ${s.mscPublications.pendingAt} + interval '1 millisecond')`,
      syncAttempts: 0,
      lastSyncAttemptAt: null,
    })
    .where(
      and(
        eq(s.mscPublications.mscId, mscId),
        eq(s.mscPublications.channelId, channelId),
        eq(s.mscPublications.status, "published"),
      ),
    );
}
/** Sipariş bağlamıyla aynı sıra: tüm kartlar, tüm yayınlar, sonra teklifler. */
async function lockExcelProducts(tx: Database, ids: string[]) {
  const unique = [...new Set(ids)].sort();
  if (!unique.length) return;
  await tx
    .select({ id: s.masterStockCards.id })
    .from(s.masterStockCards)
    .where(inArray(s.masterStockCards.id, unique))
    .orderBy(asc(s.masterStockCards.id))
    .for("update");
  await tx
    .select({ id: s.mscPublications.id })
    .from(s.mscPublications)
    .where(inArray(s.mscPublications.mscId, unique))
    .orderBy(asc(s.mscPublications.id))
    .for("update");
}
export async function excelDashboardData(tid: string, mscId?: string) {
  return withTenant(tid, async (tx) => {
    const profiles = await tx
      .select()
      .from(s.excelProfiles)
      .orderBy(desc(s.excelProfiles.updatedAt));
    const offers = await tx
      .select({
        offer: s.excelOffers,
        name: s.masterStockCards.name,
        sku: s.masterStockCards.sku,
        profileName: s.excelProfiles.name,
        channelName: s.channels.name,
        publicationStatus: s.mscPublications.status,
        pendingAt: s.mscPublications.pendingAt,
        syncAttempts: s.mscPublications.syncAttempts,
      })
      .from(s.excelOffers)
      .innerJoin(
        s.masterStockCards,
        eq(s.masterStockCards.id, s.excelOffers.mscId),
      )
      .innerJoin(
        s.excelProfiles,
        eq(s.excelProfiles.id, s.excelOffers.profileId),
      )
      .innerJoin(s.channels, eq(s.channels.id, s.excelOffers.channelId))
      .leftJoin(
        s.mscPublications,
        and(
          eq(s.mscPublications.mscId, s.excelOffers.mscId),
          eq(s.mscPublications.channelId, s.excelOffers.channelId),
        ),
      )
      .where(mscId ? eq(s.excelOffers.mscId, mscId) : undefined)
      .orderBy(desc(s.excelOffers.updatedAt))
      .limit(10000);
    const imports = await tx
      .select({
        id: s.excelImports.id,
        profileId: s.excelImports.profileId,
        fileName: s.excelImports.fileName,
        state: s.excelImports.state,
        createdAt: s.excelImports.createdAt,
        approvedAt: s.excelImports.approvedAt,
        headers: sql<string[]>`${s.excelImports.data}->'headers'`,
      })
      .from(s.excelImports)
      .orderBy(desc(s.excelImports.createdAt))
      .limit(100);
    const channels = await tx
      .select({ id: s.channels.id, name: s.channels.name })
      .from(s.channels)
      .where(eq(s.channels.type, "woocommerce"));
    const suppliers = await tx
      .select({ id: s.suppliers.id, name: s.suppliers.name })
      .from(s.suppliers);
    return {
      profiles,
      offers: offers.map(({ offer, ...labels }) => ({
        ...offer,
        ...labels,
        availableStock: Math.max(
          0,
          Math.min(
            offer.quota - offer.consumed,
            offer.sourceStock -
              offer.safetyStock -
              (offer.consumed - offer.baselineConsumed),
          ),
        ),
      })),
      imports,
      channels,
      suppliers,
    };
  });
}
export async function saveExcelProfileDb(
  tid: string,
  input: {
    id?: string;
    name: string;
    supplierId: string | null;
    channelId: string;
    settings: Record<string, unknown>;
    version?: number;
  },
) {
  return withTenant(tid, async (tx) => {
    const [channel] = await tx
      .select()
      .from(s.channels)
      .where(
        and(
          eq(s.channels.id, input.channelId),
          eq(s.channels.type, "woocommerce"),
        ),
      );
    if (!channel) throw new Error("WooCommerce sitesi bulunamadı.");
    if (
      input.supplierId &&
      !(
        await tx
          .select({ id: s.suppliers.id })
          .from(s.suppliers)
          .where(eq(s.suppliers.id, input.supplierId))
      ).length
    )
      throw new Error("Tedarikçi bulunamadı.");
    if (input.id) {
      const [old] = await tx
        .select()
        .from(s.excelProfiles)
        .where(eq(s.excelProfiles.id, input.id))
        .for("update");
      if (!old) throw new Error("Profil bulunamadı.");
      if (old.supplierId !== input.supplierId)
        throw new Error(
          "Profil tedarikçisi değiştirilemez; yeni profil oluşturun.",
        );
      if (old.channelId !== input.channelId)
        throw new Error("Profil sitesi değiştirilemez; yeni profil oluşturun.");
      if (input.version !== old.version)
        throw new Error("Profil değişmiş. Sayfayı yenileyin.");
      const [row] = await tx
        .update(s.excelProfiles)
        .set({
          name: input.name,
          supplierId: input.supplierId,
          settings: input.settings,
          version: old.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(s.excelProfiles.id, old.id))
        .returning();
      return row;
    }
    const [row] = await tx
      .insert(s.excelProfiles)
      .values({
        tenantId: tid,
        name: input.name,
        supplierId: input.supplierId,
        channelId: input.channelId,
        settings: input.settings,
      })
      .returning();
    return row;
  });
}
export async function createExcelImportDb(
  tid: string,
  input: {
    profileId: string;
    fileName: string;
    hash: string;
    fileDate: Date;
    data: { headers: string[]; rows: string[][] };
  },
) {
  return withTenant(tid, async (tx) => {
    const [p] = await tx
      .select()
      .from(s.excelProfiles)
      .where(eq(s.excelProfiles.id, input.profileId))
      .for("update");
    if (!p) throw new Error("Profil bulunamadı.");
    const [old] = await tx
      .select()
      .from(s.excelImports)
      .where(
        and(
          eq(s.excelImports.profileId, p.id),
          eq(s.excelImports.hash, input.hash),
        ),
      );
    if (old) {
      if (old.state === "approved")
        throw new Error(
          "Bu dosya daha önce onaylandı; stok yeniden artırılmaz.",
        );
      if (old.profileVersion !== p.version) {
        const [fresh] = await tx
          .update(s.excelImports)
          .set({ profileVersion: p.version, preview: null })
          .where(eq(s.excelImports.id, old.id))
          .returning();
        return fresh;
      }
      return old;
    }
    const [row] = await tx
      .insert(s.excelImports)
      .values({ ...input, tenantId: tid, profileVersion: p.version })
      .returning();
    return row;
  });
}
export async function excelImportContext(tid: string, id: string) {
  return withTenant(tid, async (tx) => {
    const [imp] = await tx
      .select()
      .from(s.excelImports)
      .where(eq(s.excelImports.id, id));
    if (!imp) throw new Error("Yükleme bulunamadı.");
    const [profile] = await tx
      .select()
      .from(s.excelProfiles)
      .where(eq(s.excelProfiles.id, imp.profileId));
    const offers = await tx
      .select()
      .from(s.excelOffers)
      .where(eq(s.excelOffers.profileId, profile.id));
    const matches = await tx
      .select()
      .from(s.excelMatches)
      .where(eq(s.excelMatches.profileId, profile.id));
    return { imp, profile, offers, matches };
  });
}
export async function findExcelCardsDb(
  tid: string,
  input: {
    identifiers?: string[];
    ids?: string[];
    search?: string;
    matchField?: "sku" | "barcode" | "matchedSku";
  },
) {
  return withTenant(tid, async (tx) => {
    const c = s.masterStockCards;
    const matchColumn =
      input.matchField === "matchedSku"
        ? s.feedProducts.matchValue
        : input.matchField === "barcode"
          ? c.barcode
          : c.sku;
    const condition = input.search
      ? or(
          sql`${c.name} ilike ${"%" + input.search + "%"}`,
          sql`${c.sku} ilike ${"%" + input.search + "%"}`,
        )
      : or(
          input.ids?.length ? inArray(c.id, input.ids) : undefined,
          input.identifiers?.length
            ? inArray(matchColumn, input.identifiers)
            : undefined,
          !input.matchField && input.identifiers?.length
            ? inArray(c.barcode, input.identifiers)
            : undefined,
        );
    if (!condition) return [];
    return tx
      .select({ ...getTableColumns(c), matchedSku: s.feedProducts.matchValue })
      .from(c)
      .leftJoin(s.feedProducts, eq(s.feedProducts.id, c.sourceFeedProductId))
      .where(and(sql`${c.deletedAt} is null`, condition))
      .limit(input.search ? 30 : 20000);
  });
}
export async function storeExcelPreviewDb(
  tid: string,
  id: string,
  preview: ExcelStoredPreview,
) {
  return withTenant(tid, async (tx) => {
    const [row] = await tx
      .update(s.excelImports)
      .set({ preview: preview as unknown as Record<string, unknown> })
      .where(and(eq(s.excelImports.id, id), eq(s.excelImports.state, "draft")))
      .returning();
    if (!row) throw new Error("Onaylanmış yükleme değiştirilemez.");
    return row;
  });
}
export async function approveExcelImportDb(
  tid: string,
  id: string,
  decisions: {
    rowId: string;
    selected: boolean;
    mscId?: string;
    createDraft?: boolean;
  }[],
  expectedPreviewTime: string,
) {
  return withTenant(tid, async (tx) => {
    const [initial] = await tx
      .select()
      .from(s.excelImports)
      .where(eq(s.excelImports.id, id));
    if (!initial) throw new Error("Yükleme bulunamadı.");
    const [profile] = await tx
      .select()
      .from(s.excelProfiles)
      .where(eq(s.excelProfiles.id, initial.profileId))
      .for("update");
    const [imp] = await tx
      .select()
      .from(s.excelImports)
      .where(eq(s.excelImports.id, id))
      .for("update");
    if (!imp || imp.state !== "draft")
      throw new Error("Yükleme onaylanmış veya bulunamadı.");
    if (profile.version !== imp.profileVersion)
      throw new Error("Profil değişti; dosyayı yeniden yükleyin.");
    const preview = imp.preview as unknown as ExcelStoredPreview;
    if (!preview || preview.generatedAt !== expectedPreviewTime)
      throw new Error("Önizleme değişti. Yeniden inceleyin.");
    const [newer] = await tx
      .select()
      .from(s.excelImports)
      .where(
        and(
          eq(s.excelImports.profileId, profile.id),
          eq(s.excelImports.state, "approved"),
          sql`${s.excelImports.fileDate} >= ${imp.fileDate.toISOString()}`,
        ),
      )
      .limit(1);
    if (newer)
      throw new Error(
        "Bu dosyadan daha yeni veya aynı tarihli stok bildirimi onaylanmış.",
      );
    validateExcelSelection(
      preview.rows,
      decisions,
      profile.settings.fullSnapshot === true,
    );
    await lockExcelProducts(
      tx,
      preview.rows
        .filter((r) => decisions.some((d) => d.selected && d.rowId === r.rowId))
        .map((r) => r.mscId)
        .filter(Boolean),
    );
    const seen = new Set<string>();
    let applied = 0,
      stopped = 0;
    const now = new Date();
    for (const d of decisions.filter((x) => x.selected)) {
      if (seen.has(d.rowId)) throw new Error("Tekrarlanan satır seçimi.");
      seen.add(d.rowId);
      const r = preview.rows.find((x) => x.rowId === d.rowId);
      if (!r || r.errors.length) throw new Error("Hatalı satır onaylanamaz.");
      // Eşleşme istemciden onay sırasında değiştirilemez; server yeniden önizleme yapmış olmalı.
      if (d.mscId && d.mscId !== r.mscId)
        throw new Error("Ürün eşleştirmesi için önizlemeyi yenileyin.");
      const mscId = r.mscId;
      if (!mscId) throw new Error("Ürün eşleştirilmedi.");
      const [card] = await tx
        .select()
        .from(s.masterStockCards)
        .where(
          and(
            eq(s.masterStockCards.id, mscId),
            sql`${s.masterStockCards.deletedAt} is null`,
          ),
        )
        .for("update");
      if (!card) throw new Error("Ürün bulunamadı.");
      const [old] = await tx
        .select()
        .from(s.excelOffers)
        .where(
          and(
            eq(s.excelOffers.profileId, profile.id),
            eq(s.excelOffers.mscId, mscId),
          ),
        )
        .for("update");
      if (!r.included || r.action === "stop") {
        if (old && liveStates.includes(old.state)) {
          await tx
            .update(s.excelOffers)
            .set({
              state: "confirmation",
              reason: "Yeni dosyada yok veya import koşullarını sağlamıyor.",
              updatedAt: nextOfferRevision,
              importId: imp.id,
            })
            .where(eq(s.excelOffers.id, old.id));
          await pending(tx, mscId, profile.channelId);
          stopped++;
        }
        continue;
      }
      const conflicts = await tx
        .select()
        .from(s.excelOffers)
        .where(
          and(
            eq(s.excelOffers.mscId, mscId),
            inArray(s.excelOffers.state, liveStates),
            sql`${s.excelOffers.profileId} <> ${profile.id}`,
          ),
        )
        .for("update");
      if (conflicts.length)
        throw new Error(
          `${card.name}: başka aktif Excel profili var. Önce o teklifi sonlandırın.`,
        );
      const consumed = old?.consumed ?? 0;
      const quota = old?.quota ?? r.quota;
      const expiresAt = new Date(
        imp.fileDate.getTime() + Number(profile.settings.validHours) * 3600000,
      );
      if (expiresAt <= now)
        throw new Error(
          "Dosyanın teyit süresi geçmiş. Güncel tarihli dosya kullanın.",
        );
      const [sold] = old
        ? await tx
            .select({
              quantity: sql<number>`coalesce(sum(${s.excelOrderLedger.quantity}),0)::integer`,
            })
            .from(s.excelOrderLedger)
            .innerJoin(s.orders, eq(s.orders.id, s.excelOrderLedger.orderId))
            .where(
              and(
                eq(s.excelOrderLedger.offerId, old.id),
                sql`(${s.orders.orderDate} is null or ${s.orders.orderDate} > ${imp.fileDate.toISOString()})`,
              ),
            )
        : [];
      const baselineConsumed = excelSnapshotBaseline(
        consumed,
        Number(sold?.quantity ?? 0),
      );
      const remaining =
        r.sourceStock - r.safetyStock - (consumed - baselineConsumed);
      const state =
        old?.state === "ended"
          ? "ended"
          : old?.state === "exhausted" || consumed >= quota
            ? "exhausted"
            : remaining <= 0
              ? "confirmation"
              : "active";
      const values = {
        sourceKey: r.sourceKey,
        state,
        reason: state === "confirmation" ? "Güvenlik sınırı" : "",
        sourceStock: r.sourceStock,
        safetyStock: r.safetyStock,
        quota,
        consumed,
        baselineConsumed,
        snapshotAt: imp.fileDate,
        endedAt:
          old?.endedAt ?? (["ended", "exhausted"].includes(state) ? now : null),
        cost: String(r.cost),
        vat: String(r.vat),
        currency: r.currency,
        minimum: r.minimum,
        pricing: r.pricing,
        expiresAt,
        updatedAt: now,
        importId: imp.id,
      };
      if (old)
        await tx
          .update(s.excelOffers)
          .set({ ...values, updatedAt: nextOfferRevision })
          .where(eq(s.excelOffers.id, old.id));
      else
        await tx.insert(s.excelOffers).values({
          ...values,
          tenantId: tid,
          profileId: profile.id,
          mscId,
          channelId: profile.channelId,
        });
      await tx
        .insert(s.excelMatches)
        .values({
          tenantId: tid,
          profileId: profile.id,
          sourceKey: r.sourceKey,
          mscId,
        })
        .onConflictDoUpdate({
          target: [s.excelMatches.profileId, s.excelMatches.sourceKey],
          set: { mscId },
        });
      if (state === "active")
        await tx
          .update(s.mscPublications)
          .set({ status: "published" })
          .where(
            and(
              eq(s.mscPublications.mscId, mscId),
              eq(s.mscPublications.channelId, profile.channelId),
              eq(s.mscPublications.status, "removed"),
              sql`${s.mscPublications.wooProductId} is not null`,
            ),
          );
      await pending(tx, mscId, profile.channelId);
      applied++;
    }
    if (!seen.size) throw new Error("En az bir satır seçin.");
    await tx
      .update(s.excelImports)
      .set({
        state: "approved",
        approvedAt: now,
        preview: {
          ...preview,
          approval: {
            applied,
            stopped,
            rows: decisions.filter((d) => d.selected).map((d) => d.rowId),
          },
        } as unknown as Record<string, unknown>,
      })
      .where(eq(s.excelImports.id, id));
    await tx
      .update(s.excelProfiles)
      .set({
        settings: { ...profile.settings, mapping: preview.mapping },
        updatedAt: now,
      })
      .where(eq(s.excelProfiles.id, profile.id));
    return { applied, stopped };
  });
}
export async function endExcelOfferDb(tid: string, id: string) {
  return withTenant(tid, async (tx) => {
    const [initial] = await tx
      .select()
      .from(s.excelOffers)
      .where(eq(s.excelOffers.id, id));
    if (!initial) throw new Error("Teklif bulunamadı.");
    await lockExcelProducts(tx, [initial.mscId]);
    const [offer] = await tx
      .select()
      .from(s.excelOffers)
      .where(eq(s.excelOffers.id, id))
      .for("update");
    if (!offer) throw new Error("Teklif bulunamadı.");
    await tx
      .update(s.excelOffers)
      .set({
        state: "ended",
        reason: "Kullanıcı sonlandırdı",
        endedAt: offer.endedAt ?? new Date(),
        updatedAt: nextOfferRevision,
      })
      .where(eq(s.excelOffers.id, id));
    await pending(tx, offer.mscId, offer.channelId);
  });
}
/**
 * Kotası biten / sonlandırılan teklifi YENİ kota ile yeniden başlatır. Eski dönemin satışları sayılmaz
 * (consumed=0, startedAt=now → eski siparişler pencere dışı; ledger tekrarı zaten önler). Teklif
 * stok 0 olan "teyit bekliyor" durumuna geçer (expiresAt=now) — aktifleşmesi için son onaydan DAHA YENİ
 * tarihli bir dosya onaylanmalı (spec: geriye tarihli dosya kotayı açamaz). Yeni revizyon eklentide
 * kapanmış teklifin açılmasına izin verir.
 */
export async function restartExcelOfferDb(tid: string, id: string, quota: number) {
  if (!Number.isSafeInteger(quota) || quota < 1 || quota > 1_000_000)
    throw new Error("Kota 1 ile 1.000.000 arasında tam sayı olmalı.");
  return withTenant(tid, async (tx) => {
    const [initial] = await tx
      .select()
      .from(s.excelOffers)
      .where(eq(s.excelOffers.id, id));
    if (!initial) throw new Error("Teklif bulunamadı.");
    await lockExcelProducts(tx, [initial.mscId]);
    const [offer] = await tx
      .select()
      .from(s.excelOffers)
      .where(eq(s.excelOffers.id, id))
      .for("update");
    if (!offer) throw new Error("Teklif bulunamadı.");
    if (!["ended", "exhausted"].includes(offer.state))
      throw new Error("Yalnız kotası dolmuş veya sonlandırılmış teklif yeniden başlatılabilir.");
    const conflicts = await tx
      .select({ id: s.excelOffers.id })
      .from(s.excelOffers)
      .where(
        and(
          eq(s.excelOffers.mscId, offer.mscId),
          inArray(s.excelOffers.state, liveStates),
          sql`${s.excelOffers.id} <> ${offer.id}`,
        ),
      );
    if (conflicts.length)
      throw new Error("Bu ürünün başka bir canlı Excel teklifi var. Önce onu sonlandırın.");
    const now = new Date();
    await tx
      .update(s.excelOffers)
      .set({
        state: "confirmation",
        reason: "Yeniden başlatıldı — güncel tarihli stok dosyası onayı bekleniyor.",
        quota,
        consumed: 0,
        baselineConsumed: 0,
        startedAt: now,
        endedAt: null,
        expiresAt: now,
        updatedAt: nextOfferRevision,
      })
      .where(eq(s.excelOffers.id, offer.id));
    await pending(tx, offer.mscId, offer.channelId);
  });
}
export async function updateExcelOfferPricingDb(
  tid: string,
  ids: string[],
  pricing: Record<string, unknown>,
  expectedVersions?: { id: string; updatedAt: string }[],
) {
  return withTenant(tid, async (tx) => {
    const initial = await tx
      .select({ mscId: s.excelOffers.mscId })
      .from(s.excelOffers)
      .where(inArray(s.excelOffers.id, ids));
    await lockExcelProducts(
      tx,
      initial.map((o) => o.mscId),
    );
    const offers = await tx
      .select()
      .from(s.excelOffers)
      .where(inArray(s.excelOffers.id, ids))
      .orderBy(s.excelOffers.mscId)
      .for("update");
    if (offers.length !== new Set(ids).size)
      throw new Error("Teklif bulunamadı.");
    if (
      expectedVersions &&
      offers.some(
        (o) =>
          expectedVersions.find((v) => v.id === o.id)?.updatedAt !==
          o.updatedAt.toISOString(),
      )
    )
      throw new Error("Teklif değişti; fiyat önizlemesini yenileyin.");
    for (const o of offers) {
      await tx
        .update(s.excelOffers)
        .set({
          pricing: {
            ...o.pricing,
            ...pricing,
            overrides: {
              ...((o.pricing.overrides ?? {}) as Record<string, unknown>),
              ...pricing,
            },
          },
          updatedAt: nextOfferRevision,
        })
        .where(eq(s.excelOffers.id, o.id));
      await pending(tx, o.mscId, o.channelId);
    }
  });
}
export async function getExcelOfferForPublication(
  tid: string,
  mscId: string,
  channelId: string,
) {
  return withTenant(tid, async (tx) => {
    const rows = await tx
      .select({ offer: s.excelOffers, approvedAt: s.excelImports.approvedAt })
      .from(s.excelOffers)
      .innerJoin(s.excelImports, eq(s.excelImports.id, s.excelOffers.importId))
      .where(
        and(
          eq(s.excelOffers.mscId, mscId),
          eq(s.excelOffers.channelId, channelId),
          inArray(s.excelOffers.state, managedStates),
        ),
      )
      .orderBy(
        sql`case when ${s.excelOffers.state} in ('active','confirmation') then 0 else 1 end`,
        desc(s.excelOffers.updatedAt),
      )
      .limit(1);
    if (!rows.length) return null;
    const { offer: o, approvedAt } = rows[0];
    const p = o.pricing;
    return {
      id: o.id,
      mscId: o.mscId,
      channelId: o.channelId,
      state: o.state as "active" | "confirmation" | "ended" | "exhausted",
      revision: o.importId,
      revisionAt: Math.max(approvedAt?.getTime() ?? 0, o.updatedAt.getTime()),
      remainingStock: o.sourceStock - (o.consumed - o.baselineConsumed),
      remainingQuota: o.quota - o.consumed,
      safetyStock: o.safetyStock,
      expiresAt: o.expiresAt,
      cost: String(p.costOverride ?? o.cost),
      costIncludesVat: false,
      vatRate: Number(o.vat),
      minOrderQuantity: o.minimum,
      pricing: {
        checkoutGuard: p.checkoutGuard !== false,
        fxRate: Number(p.fxRate ?? 1),
        discounts: [1, 2, 3, 4, 5].map((n) => Number(p["discount" + n] ?? 0)),
        supplierMargin: 0,
        marginValue: Number(p.marginValue ?? 0),
        marginType: (p.marginType ?? "percent") as "percent" | "fixed",
        extraProfit: Number(p.extraProfit ?? 0),
        extraShipping: Number(p.extraShipping ?? 0),
      },
    };
  });
}
export async function debitOrderExcelOffers(
  tx: Database,
  tid: string,
  orderId: string,
  input: OrderUpsertInput,
  context: OrderStockContext,
): Promise<Set<string>> {
  const handled = new Set<string>();
  if (
    !shouldDebitOrderStock(input.source, input.normalizedStatus, input.status)
  )
    return handled;
  for (const [mscId, qty] of context.quantities.get(input) ?? []) {
    const candidates = await tx
      .select()
      .from(s.excelOffers)
      .where(
        and(
          eq(s.excelOffers.mscId, mscId),
          eq(s.excelOffers.channelId, input.channelId),
        ),
      )
      .orderBy(desc(s.excelOffers.startedAt))
      .for("update");
    const publication = context.publications.get(`${mscId}:${input.channelId}`);
    const items = input.items.filter(
      (item) =>
        Number.isSafeInteger(item.quantity) &&
        item.quantity > 0 &&
        (input.source === "woocommerce"
          ? !!item.externalProductId &&
            item.externalProductId === publication?.wooProductId
          : !!item.externalStockCode &&
            item.externalStockCode === publication?.externalSku),
    );
    if (items.reduce((sum, item) => sum + item.quantity, 0) !== qty) continue;
    const explicitIds = [
      ...new Set(
        items
          .map((item) => item.excelOfferId)
          .filter((id): id is string => !!id),
      ),
    ];
    if (explicitIds.length > 1)
      throw new Error(
        "Aynı ürün birden fazla Excel teklifine bağlanmış. Sipariş incelenmeli.",
      );
    const o = explicitIds.length
      ? candidates.find((x) => x.id === explicitIds[0])
      : candidates.find((x) => excelOrderInWindow(input.orderDate, x));
    if (!o) continue;
    handled.add(mscId);
    const [ledger] = await tx
      .select()
      .from(s.excelOrderLedger)
      .where(
        and(
          eq(s.excelOrderLedger.orderId, orderId),
          eq(s.excelOrderLedger.offerId, o.id),
        ),
      );
    const delta = Math.max(0, qty - (ledger?.quantity ?? 0));
    if (!delta) continue;
    await tx
      .insert(s.excelOrderLedger)
      .values({ tenantId: tid, orderId, offerId: o.id, quantity: qty })
      .onConflictDoUpdate({
        target: [s.excelOrderLedger.orderId, s.excelOrderLedger.offerId],
        set: { quantity: qty, updatedAt: new Date() },
      });
    const { consumed, baselineConsumed } = planExcelDebit({
      consumed: o.consumed,
      baselineConsumed: o.baselineConsumed,
      quantity: qty,
      accounted: ledger?.quantity ?? 0,
      orderDate: input.orderDate,
      snapshotAt: o.snapshotAt,
    });
    const remaining = Math.min(
      o.quota - consumed,
      o.sourceStock - o.safetyStock - (consumed - baselineConsumed),
    );
    const state =
      o.state === "ended"
        ? "ended"
        : o.state === "exhausted" || consumed >= o.quota
          ? "exhausted"
          : remaining <= 0
            ? "confirmation"
            : o.state;
    await tx
      .update(s.excelOffers)
      .set({
        consumed,
        baselineConsumed,
        state,
        endedAt:
          o.endedAt ??
          (["ended", "exhausted"].includes(state) ? new Date() : null),
        updatedAt: nextOfferRevision,
        reason:
          state === "confirmation"
            ? "Güvenlik sınırına ulaşıldı; tedarikçi teyidi gerekiyor."
            : o.reason,
      })
      .where(eq(s.excelOffers.id, o.id));
    await pending(tx, mscId, o.channelId);
    if (state !== o.state)
      await tx.insert(s.notifications).values({
        tenantId: tid,
        title:
          state === "exhausted"
            ? "Excel satış kotası tükendi"
            : "Excel stok teyidi gerekiyor",
        body: `${context.cards.get(mscId)?.name ?? "Ürün"}: ${remaining <= 0 ? "Satış sınırına ulaşıldı." : ""}`,
        level: "warning",
        source: "system",
        link: `/msc/excel?mscId=${mscId}`,
      });
  }
  return handled;
}
/** Yalnız worker cron'u tenantlar arası son kullanma tarihi tarar. */
export async function expireExcelOffers() {
  const db = getDb();
  const due = await db
    .select({ tenantId: s.excelOffers.tenantId })
    .from(s.excelOffers)
    .where(
      and(
        eq(s.excelOffers.state, "active"),
        sql`${s.excelOffers.expiresAt} <= now()`,
      ),
    )
    .limit(2000);
  for (const tid of new Set(due.map((r) => r.tenantId)))
    await withTenant(tid, async (tx) => {
      const initial = await tx
        .select({ id: s.excelOffers.id, mscId: s.excelOffers.mscId })
        .from(s.excelOffers)
        .where(
          and(
            eq(s.excelOffers.state, "active"),
            sql`${s.excelOffers.expiresAt} <= now()`,
          ),
        );
      if (!initial.length) return;
      await lockExcelProducts(
        tx,
        initial.map((o) => o.mscId),
      );
      const rows = await tx
        .update(s.excelOffers)
        .set({
          state: "confirmation",
          reason: "Stok teyit süresi doldu.",
          updatedAt: nextOfferRevision,
        })
        .where(
          and(
            inArray(
              s.excelOffers.id,
              initial.map((o) => o.id),
            ),
            eq(s.excelOffers.state, "active"),
            sql`${s.excelOffers.expiresAt} <= now()`,
          ),
        )
        .returning();
      for (const o of rows) {
        await pending(tx, o.mscId, o.channelId);
        await tx.insert(s.notifications).values({
          tenantId: tid,
          title: "Excel stok teyit süresi doldu",
          body: "Güncel dosyayı yükleyerek teklifinizi yeniden onaylayın.",
          level: "warning",
          source: "system",
          link: `/msc/excel?mscId=${o.mscId}`,
        });
      }
    });
  return due.length;
}

/** Tek import satırından taslak oluşturma tekrar denenebilir; aynı kaynak için ikinci kart açılmaz. */
export async function createExcelDraftDb(
  tid: string,
  importId: string,
  rowId: string,
) {
  return withTenant(tid, async (tx) => {
    const [imp] = await tx
      .select()
      .from(s.excelImports)
      .where(eq(s.excelImports.id, importId))
      .for("update");
    if (!imp || imp.state !== "draft")
      throw new Error("Taslak yükleme bulunamadı.");
    const row = (imp.preview as unknown as ExcelStoredPreview)?.rows.find(
      (r) => r.rowId === rowId,
    );
    if (!row || row.cost <= 0 || !row.name || row.mscId)
      throw new Error("Eşleşmeyen ürün için ad ve alış maliyeti gerekli.");
    const [match] = await tx
      .select()
      .from(s.excelMatches)
      .where(
        and(
          eq(s.excelMatches.profileId, imp.profileId),
          eq(s.excelMatches.sourceKey, row.sourceKey),
        ),
      );
    if (match) return { id: match.mscId };
    const existing = await tx
      .select({ id: s.masterStockCards.id })
      .from(s.masterStockCards)
      .where(
        and(
          sql`${s.masterStockCards.deletedAt} is null`,
          or(
            row.sku ? eq(s.masterStockCards.sku, row.sku) : undefined,
            row.barcode
              ? eq(s.masterStockCards.barcode, row.barcode)
              : undefined,
          ),
        ),
      )
      .limit(1);
    if (existing.length)
      throw new Error(
        "Bu kod/barkodla ürün zaten var; ürün eşleştirmesini kullanın.",
      );
    const [profile] = await tx
      .select()
      .from(s.excelProfiles)
      .where(eq(s.excelProfiles.id, imp.profileId));
    const [card] = await tx
      .insert(s.masterStockCards)
      .values({
        tenantId: tid,
        name: row.name,
        sku: row.sku || null,
        barcode: row.barcode || null,
        listPrice: String(row.cost),
        vatRate: String(row.vat),
        costCurrency: row.currency,
        stock: 0,
        supplierId: profile.supplierId,
      })
      .returning({ id: s.masterStockCards.id });
    await tx
      .insert(s.excelMatches)
      .values({
        tenantId: tid,
        profileId: profile.id,
        sourceKey: row.sourceKey,
        mscId: card.id,
      });
    return card;
  });
}

export async function excelPricingContext(
  tid: string,
  mscIds: string[],
  channelIds: string[],
) {
  return withTenant(tid, async (tx) => {
    const channels = channelIds.length
      ? await tx
          .select({
            id: s.channels.id,
            pricesTaxInclusive: s.channels.pricesTaxInclusive,
          })
          .from(s.channels)
          .where(inArray(s.channels.id, channelIds))
      : [];
    const publications =
      mscIds.length && channelIds.length
        ? await tx
            .select({
              mscId: s.mscPublications.mscId,
              channelId: s.mscPublications.channelId,
              saleEnabled: s.mscPublications.saleEnabled,
              salePercent: s.mscPublications.salePercent,
            })
            .from(s.mscPublications)
            .where(
              and(
                inArray(s.mscPublications.mscId, mscIds),
                inArray(s.mscPublications.channelId, channelIds),
              ),
            )
        : [];
    return { channels, publications };
  });
}
