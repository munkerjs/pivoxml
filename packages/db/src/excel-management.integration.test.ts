import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb, closeDb, withTenant } from "./client";
import * as s from "./schema";
import {
  approveExcelImportDb,
  createExcelDraftDb,
  createExcelImportDb,
  endExcelOfferDb,
  excelImportContext,
  getExcelOfferForPublication,
  saveExcelProfileDb,
  storeExcelPreviewDb,
  updateExcelOfferPricingDb,
  type ExcelApprovedRow,
} from "./excel-management";
import { upsertOrders, type OrderUpsertInput } from "./order-pool";
const testUrl = process.env.EXCEL_TEST_DATABASE_URL;
// Yalnız açıkça verilen yerel, atılabilir test veritabanı; DATABASE_URL tek başına asla yeterli değil.
const enabled =
  !!testUrl &&
  ["localhost", "127.0.0.1"].includes(new URL(testUrl).hostname) &&
  new URL(testUrl).port === "55439";
describe.skipIf(!enabled)("Excel local PostgreSQL transactions", () => {
  let tid: string,
    otherTid: string,
    channelId: string,
    mscId: string,
    profileId: string,
    oldImportId: string,
    importId: string,
    offerId: string;
  const now = Date.now(),
    at = (hours: number) => new Date(now - hours * 3600000);
  const hash = () => randomUUID();
  const settings = { validHours: 24, fullSnapshot: false, mapping: {} };
  const row = (): ExcelApprovedRow => ({
    rowId: "2",
    sourceKey: "sku:TEST",
    mscId,
    name: "Test",
    sku: "TEST",
    barcode: "001",
    action: "update",
    included: true,
    errors: [],
    sourceStock: 100,
    safetyStock: 0,
    quota: 200,
    cost: 10,
    vat: 20,
    currency: "TRY",
    minimum: 1,
    pricing: { fxRate: 1 },
  });
  const readOffer = async () => {
    const [o] = await withTenant(tid, (tx) =>
      tx.select().from(s.excelOffers).where(eq(s.excelOffers.id, offerId)),
    );
    return o;
  };
  function order(
    externalOrderNo: string,
    date: Date,
    quantity: number,
    explicit = false,
  ): OrderUpsertInput {
    return {
      source: "woocommerce",
      channelId,
      externalOrderNo,
      orderDate: date,
      orderNumber: externalOrderNo,
      status: "processing",
      normalizedStatus: "processing",
      customerName: null,
      customerEmail: null,
      customerPhone: null,
      customerTaxId: null,
      currency: "TRY",
      totalAmount: null,
      costTotal: null,
      profitTotal: null,
      commissionTotal: null,
      shippingCost: null,
      profitSource: null,
      shippingAddress: null,
      cargoProvider: null,
      cargoTrackingNumber: null,
      note: null,
      raw: {},
      readOnly: false,
      items: [
        {
          productName: "Test",
          sku: "TEST",
          barcode: "001",
          quantity,
          unitPrice: 12,
          mscId,
          unitCost: 10,
          lineProfit: 2,
          externalProductId: 123,
          ...(explicit
            ? { excelOfferId: offerId, excelOfferRevision: importId }
            : {}),
        },
      ],
    };
  }
  beforeAll(async () => {
    process.env.DATABASE_URL = testUrl;
    const db = getDb();
    const [tenant] = await db
      .insert(s.tenants)
      .values({ name: "Excel integration", slug: hash() })
      .returning();
    tid = tenant.id;
    const [other] = await db
      .insert(s.tenants)
      .values({ name: "Other tenant", slug: hash() })
      .returning();
    otherTid = other.id;
    const [ch] = await db
      .insert(s.channels)
      .values({ tenantId: tid, name: "Test Woo", type: "woocommerce" })
      .returning();
    channelId = ch.id;
    const [card] = await db
      .insert(s.masterStockCards)
      .values({
        tenantId: tid,
        name: "Test",
        sku: "TEST",
        barcode: "001",
        stock: 999,
        listPrice: "10",
      })
      .returning();
    mscId = card.id;
    await db.insert(s.mscPublications).values({
      tenantId: tid,
      mscId,
      channelId,
      wooProductId: 123,
      status: "removed",
    });
    const profile = await saveExcelProfileDb(tid, {
      name: "Test profile",
      supplierId: null,
      channelId,
      settings,
    });
    profileId = profile.id;
    const [prior] = await db
      .insert(s.excelImports)
      .values({
        tenantId: tid,
        profileId,
        fileName: "prior.csv",
        hash: hash(),
        state: "approved",
        fileDate: at(4),
        data: { headers: ["SKU"], rows: [] },
        profileVersion: 1,
        approvedAt: at(4),
      })
      .returning();
    oldImportId = prior.id;
    const [offer] = await db
      .insert(s.excelOffers)
      .values({
        tenantId: tid,
        profileId,
        mscId,
        channelId,
        importId: oldImportId,
        sourceKey: "sku:TEST",
        sourceStock: 100,
        safetyStock: 0,
        quota: 200,
        consumed: 20,
        baselineConsumed: 0,
        cost: "10",
        vat: "20",
        currency: "TRY",
        minimum: 1,
        pricing: { fxRate: 1 },
        expiresAt: new Date(now + 86400000),
        snapshotAt: at(4),
        startedAt: at(4),
      })
      .returning();
    offerId = offer.id;
    for (const [hours, quantity] of [
      [3, 5],
      [1, 15],
    ]) {
      const [sale] = await db
        .insert(s.orders)
        .values({
          tenantId: tid,
          source: "woocommerce",
          channelId,
          externalOrderNo: hash(),
          orderDate: at(hours),
          normalizedStatus: "processing",
        })
        .returning();
      await db
        .insert(s.excelOrderLedger)
        .values({ tenantId: tid, offerId, orderId: sale.id, quantity });
    }
    const imp = await createExcelImportDb(tid, {
      profileId,
      fileName: "current.csv",
      hash: hash(),
      fileDate: at(2),
      data: { headers: ["SKU"], rows: [["TEST"]] },
    });
    importId = imp.id;
  });
  afterAll(async () => {
    if (tid) await getDb().delete(s.tenants).where(eq(s.tenants.id, tid));
    if (otherTid)
      await getDb().delete(s.tenants).where(eq(s.tenants.id, otherTid));
    await closeDb();
  });
  it("isolates imports and offers across tenants", async () => {
    await expect(excelImportContext(otherTid, importId)).rejects.toThrow(
      "Yükleme bulunamadı",
    );
    expect(
      await getExcelOfferForPublication(otherTid, mscId, channelId),
    ).toBeNull();
  });
  it("rejects stale preview then deducts already-recorded post-file sales and restores removed publication", async () => {
    await storeExcelPreviewDb(tid, importId, {
      rows: [row()],
      mapping: { code: "SKU" },
      generatedAt: "reviewed",
    });
    await expect(
      approveExcelImportDb(
        tid,
        importId,
        [{ rowId: "2", selected: true }],
        "stale",
      ),
    ).rejects.toThrow("Önizleme değişti");
    await approveExcelImportDb(
      tid,
      importId,
      [{ rowId: "2", selected: true }],
      "reviewed",
    );
    expect(await readOffer()).toMatchObject({
      consumed: 20,
      baselineConsumed: 5,
      state: "active",
    });
    expect(
      (await getExcelOfferForPublication(tid, mscId, channelId))
        ?.remainingStock,
    ).toBe(85);
    const [publication] = await getDb()
      .select()
      .from(s.mscPublications)
      .where(
        and(
          eq(s.mscPublications.mscId, mscId),
          eq(s.mscPublications.channelId, channelId),
        ),
      );
    expect(publication.status).toBe("published");
    expect(publication.pendingAt).not.toBeNull();
    await expect(
      approveExcelImportDb(
        tid,
        importId,
        [{ rowId: "2", selected: true }],
        "reviewed",
      ),
    ).rejects.toThrow();
  });
  it("accounts late orders and repeat imports exactly once without corrupting source stock", async () => {
    const old = order("late-before", at(2.5), 7);
    await upsertOrders(tid, [old]);
    expect(await readOffer()).toMatchObject({
      consumed: 27,
      baselineConsumed: 12,
    });
    expect(
      (await getExcelOfferForPublication(tid, mscId, channelId))
        ?.remainingStock,
    ).toBe(85);
    const fresh = order("late-after", at(0.5), 3);
    await upsertOrders(tid, [fresh]);
    await upsertOrders(tid, [fresh]);
    expect(await readOffer()).toMatchObject({
      consumed: 30,
      baselineConsumed: 12,
    });
    expect(
      (await getExcelOfferForPublication(tid, mscId, channelId))
        ?.remainingStock,
    ).toBe(82);
  });
  it("serializes concurrent pricing and order updates without deadlock and rejects stale pricing versions", async () => {
    const before = await readOffer();
    await Promise.all([
      upsertOrders(tid, [order("late-after", at(0.5), 3)]),
      updateExcelOfferPricingDb(
        tid,
        [offerId],
        { marginValue: 5, costOverride: 15 },
        [{ id: offerId, updatedAt: before.updatedAt.toISOString() }],
      ),
    ]);
    expect((await readOffer()).consumed).toBe(30);
    expect(
      (await getExcelOfferForPublication(tid, mscId, channelId))?.cost,
    ).toBe("15");
    await expect(
      updateExcelOfferPricingDb(tid, [offerId], { marginValue: 0 }, [
        { id: offerId, updatedAt: before.updatedAt.toISOString() },
      ]),
    ).rejects.toThrow("Teklif değişti");
  });
  it("keeps the terminal window immutable and honors explicit attribution after end", async () => {
    await endExcelOfferDb(tid, offerId);
    const ended = (await readOffer()).endedAt;
    const revision = (await getExcelOfferForPublication(tid, mscId, channelId))!
      .revisionAt;
    await updateExcelOfferPricingDb(tid, [offerId], { marginValue: 12 });
    expect((await readOffer()).endedAt).toEqual(ended);
    expect(
      (await getExcelOfferForPublication(tid, mscId, channelId))!.revisionAt,
    ).toBeGreaterThan(revision);
    await upsertOrders(tid, [
      order("ordinary-after-end", new Date(Date.now() + 60000), 2),
    ]);
    expect((await readOffer()).consumed).toBe(30);
    await upsertOrders(tid, [
      order("explicit-after-end", new Date(Date.now() + 60000), 2, true),
    ]);
    expect(await readOffer()).toMatchObject({
      consumed: 32,
      state: "ended",
      endedAt: ended,
    });
  });
  it("refreshes obsolete draft versions, enforces full-snapshot stops and never reopens ended offers", async () => {
    const fileHash = hash();
    const input = {
      profileId,
      fileName: "next.csv",
      hash: fileHash,
      fileDate: at(0.1),
      data: { headers: ["SKU"], rows: [["TEST"]] },
    };
    let imp = await createExcelImportDb(tid, input);
    await saveExcelProfileDb(tid, {
      id: profileId,
      name: "Test profile",
      supplierId: null,
      channelId,
      settings: { ...settings, fullSnapshot: true },
      version: 1,
    });
    imp = await createExcelImportDb(tid, input);
    expect(imp.profileVersion).toBe(2);
    expect(imp.preview).toBeNull();
    await storeExcelPreviewDb(tid, imp.id, {
      rows: [{ ...row(), action: "stop", included: false }],
      mapping: {},
      generatedAt: "stops",
    });
    await expect(
      approveExcelImportDb(tid, imp.id, [], "stops"),
    ).rejects.toThrow("Tam liste");
    await storeExcelPreviewDb(tid, imp.id, {
      rows: [row(), { ...row(), rowId: "duplicate" }],
      mapping: {},
      generatedAt: "duplicates",
    });
    await expect(
      approveExcelImportDb(
        tid,
        imp.id,
        [
          { rowId: "2", selected: true },
          { rowId: "duplicate", selected: true },
        ],
        "duplicates",
      ),
    ).rejects.toThrow("Aynı ürün");
    await storeExcelPreviewDb(tid, imp.id, {
      rows: [row()],
      mapping: {},
      generatedAt: "terminal",
    });
    await approveExcelImportDb(
      tid,
      imp.id,
      [{ rowId: "2", selected: true }],
      "terminal",
    );
    expect((await readOffer()).state).toBe("ended");
  });
  it("makes exhausted quota terminal across newer imports", async () => {
    await getDb()
      .update(s.excelOffers)
      .set({ state: "active", endedAt: null, quota: 34 })
      .where(eq(s.excelOffers.id, offerId));
    await upsertOrders(tid, [
      order("last-quota", new Date(Date.now() + 60000), 2, true),
    ]);
    const exhausted = await readOffer();
    expect(exhausted.state).toBe("exhausted");
    expect(exhausted.endedAt).not.toBeNull();
    const next = await createExcelImportDb(tid, {
      profileId,
      fileName: "newer.csv",
      hash: hash(),
      fileDate: at(0.01),
      data: { headers: ["SKU"], rows: [["TEST"]] },
    });
    await storeExcelPreviewDb(tid, next.id, {
      rows: [row()],
      mapping: {},
      generatedAt: "quota",
    });
    await approveExcelImportDb(
      tid,
      next.id,
      [{ rowId: "2", selected: true }],
      "quota",
    );
    expect(await readOffer()).toMatchObject({
      state: "exhausted",
      quota: 34,
      consumed: 34,
      endedAt: exhausted.endedAt,
    });
  });
  it("creates one zero-stock draft for repeated or concurrent row requests", async () => {
    const imp = await createExcelImportDb(tid, {
      profileId,
      fileName: "draft.csv",
      hash: hash(),
      fileDate: at(0),
      data: { headers: ["SKU"], rows: [["NEW-DRAFT"]] },
    });
    await storeExcelPreviewDb(tid, imp.id, {
      rows: [
        {
          ...row(),
          rowId: "draft",
          mscId: "",
          sku: "NEW-DRAFT",
          barcode: "009999",
          sourceKey: "sku:NEW-DRAFT",
          name: "Yeni ürün",
        },
      ],
      mapping: {},
      generatedAt: "draft",
    });
    const [first, second] = await Promise.all([
      createExcelDraftDb(tid, imp.id, "draft"),
      createExcelDraftDb(tid, imp.id, "draft"),
    ]);
    expect(first.id).toBe(second.id);
    const [card] = await getDb()
      .select()
      .from(s.masterStockCards)
      .where(eq(s.masterStockCards.id, first.id));
    expect(card.stock).toBe(0);
    expect(card.feedId).toBeNull();
    expect(card.sku).toBe("NEW-DRAFT");
  });
});
