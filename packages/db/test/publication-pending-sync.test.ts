import { beforeAll, afterAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";
let channelId = "";

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-pend", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Tedarikçi" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
  const [ch] = await h.db.insert(schema.channels).values({ tenantId, name: "Site", storeUrl: "https://ornek.test" }).returning();
  channelId = ch.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

let seq = 100;
/** Yayında bir MSC kurar. synced:false → priming durumu (last_synced boş). */
async function mkPub(sku: string, opts: { updateFields?: string[] | null; synced?: boolean; status?: string } = {}): Promise<{ mscId: string; pubId: string }> {
  const { schema } = await import("../src/index");
  const [m] = await h.db.insert(schema.masterStockCards).values({
    tenantId, feedId, name: `Ürün ${sku}`, sku, listPrice: "100", stock: 5,
  }).returning();
  const [p] = await h.db.insert(schema.mscPublications).values({
    tenantId, mscId: m.id, channelId, wooProductId: ++seq,
    status: "published", updateFields: opts.updateFields ?? null,
    ...(opts.synced === false ? {} : { lastSyncedPrice: "120.00", lastSyncedStock: 5 }),
    ...(opts.status ? { status: opts.status as never } : {}),
  }).returning();
  return { mscId: m.id, pubId: p.id };
}
async function pubRow(pubId: string) {
  const { schema } = await import("../src/index");
  const [r] = await h.db.select().from(schema.mscPublications).where(eq(schema.mscPublications.id, pubId));
  return r;
}

test("mark → pending damgası basar, last_synced'e DOKUNMAZ (dedup korunur); clear ile düşer", async () => {
  const { markPublicationsPendingSync, listUnsyncedPublishedMscIdsByFeed, clearPublicationPending } = await import("../src/index");
  const a = await mkPub("PS-A");

  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([]);
  expect(await markPublicationsPendingSync(tenantId, [a.mscId])).toBe(1);

  const after = await pubRow(a.pubId);
  expect(after.pendingAt).not.toBeNull();
  expect(after.lastSyncedPrice).toBe("120.00"); // dedup için korunuyor — NULL'lanmadı
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([a.mscId]);

  // KESİNTİ SİMÜLASYONU: yazma turu kesildi → işaret DB'de durur, ikinci okuma aynı işi görür.
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([a.mscId]);

  await clearPublicationPending(tenantId, a.pubId, after.pendingAt);
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([]);
});

test("CAS yarışı: eski damgayla temizleme YENİ işareti silemez → yeni fiyat kaybolmaz", async () => {
  const { markPublicationsPendingSync, listUnsyncedPublishedMscIdsByFeed, clearPublicationPending } = await import("../src/index");
  const a = await mkPub("PS-CAS");

  // Drain işe başladı: T1 damgasını okudu.
  await markPublicationsPendingSync(tenantId, [a.mscId]);
  const t1 = (await pubRow(a.pubId)).pendingAt;

  // O sırada feed senkronu YENİ değişiklik işledi: T2 damgası bastı.
  await new Promise((r) => setTimeout(r, 5)); // damga farklı olsun
  await markPublicationsPendingSync(tenantId, [a.mscId]);
  const t2 = (await pubRow(a.pubId)).pendingAt;
  expect(t2?.getTime()).not.toBe(t1?.getTime());

  // Drain P1'i yazıp ESKİ damgayla temizlemeye kalktı → CAS uyuşmaz → işaret KALIR.
  await clearPublicationPending(tenantId, a.pubId, t1);
  expect((await pubRow(a.pubId)).pendingAt).not.toBeNull();
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([a.mscId]); // P2 sonraki turda gider ✓

  await clearPublicationPending(tenantId, a.pubId, t2); // doğru damga → düşer
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([]);
});

test("backoff: başarısız denemeler seçimi öteler; YENİ değişiklik (mark) cezayı sıfırlar", async () => {
  const { markPublicationsPendingSync, listUnsyncedPublishedMscIdsByFeed, bumpPublicationSyncAttempt } = await import("../src/index");
  const a = await mkPub("PS-BACK");

  await markPublicationsPendingSync(tenantId, [a.mscId]);
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([a.mscId]);

  // 2 başarısız deneme → son deneme ŞİMDİ → 5dk×2^2=20dk dolmadan seçilmez.
  await bumpPublicationSyncAttempt(tenantId, a.pubId);
  await bumpPublicationSyncAttempt(tenantId, a.pubId);
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([]); // beklemede — spam yok
  expect((await pubRow(a.pubId)).pendingAt).not.toBeNull(); // ama iş KAYBOLMADI

  // Taze veri geldi → mark sayaçları sıfırlar → hemen denenir.
  await markPublicationsPendingSync(tenantId, [a.mscId]);
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toEqual([a.mscId]);
  expect((await pubRow(a.pubId)).syncAttempts).toBe(0);

  // İzolasyon: bu ürünü kuyruktan düşür ki sonraki testlerin listeleri temiz kalsın.
  const { clearPublicationPending } = await import("../src/index");
  await clearPublicationPending(tenantId, a.pubId, (await pubRow(a.pubId)).pendingAt);
});

test("ensurePending: yaz-doğrula sapmasında pending boşsa doldurulur (tek denemede vazgeçilmez)", async () => {
  const { bumpPublicationSyncAttempt, listUnsyncedPublishedMscIdsByFeed } = await import("../src/index");
  const a = await mkPub("PS-ENS"); // synced dolu + pending boş = priming dışı normal ürün

  // Mismatch dalı: bump(ensurePending) → pending doldu, ürün kuyruğa girdi (backoff 1. deneme: 10dk sonra).
  await bumpPublicationSyncAttempt(tenantId, a.pubId, { ensurePending: true });
  const r = await pubRow(a.pubId);
  expect(r.pendingAt).not.toBeNull();
  expect(r.syncAttempts).toBe(1);
  // backoff nedeniyle şu an listede değil ama iş kayıtlı — süre dolunca seçilecek.
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).not.toContain(a.mscId);
});

test("update_fields duyarlılığı: yalnız 'stock' gönderen yayın, fiyat NULL diye sonsuza dek bekletilmez", async () => {
  const { listUnsyncedPublishedMscIdsByFeed, setPublicationSynced } = await import("../src/index");
  const onlyStock = await mkPub("PS-STOCK", { updateFields: ["stock"], synced: false });

  // Priming: stok senkronu bekliyor.
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).toContain(onlyStock.mscId);
  // Stok yazıldı (fiyat bu yayında hiç gönderilmez → last_synced_price NULL kalır) → listeden düşer.
  await setPublicationSynced(tenantId, onlyStock.pubId, null, 5);
  expect(await listUnsyncedPublishedMscIdsByFeed(tenantId, feedId)).not.toContain(onlyStock.mscId);
});

test("removed yayın işaretlenmez; drain listesi bekleyeni tenant'ıyla görür", async () => {
  const { markPublicationsPendingSync, listPendingSitePublications } = await import("../src/index");
  const removed = await mkPub("PS-REM", { status: "removed" });
  const live = await mkPub("PS-LIVE");

  expect(await markPublicationsPendingSync(tenantId, [removed.mscId, live.mscId])).toBe(1);

  const mine = (await listPendingSitePublications(100)).filter((p) => p.tenantId === tenantId);
  expect(mine.map((p) => p.mscId)).toContain(live.mscId);
  expect(mine.map((p) => p.mscId)).not.toContain(removed.mscId);
});

test("içerik işareti: alanlar BİRLEŞİR (iki ayrı senkronun alanları kaybolmaz), clear ikisini de sıfırlar", async () => {
  const { markPublicationsPendingContent, clearPublicationPending } = await import("../src/index");
  const a = await mkPub("PS-CONT");

  await markPublicationsPendingContent(tenantId, [{ id: a.mscId, fields: ["name", "images"] }]);
  await markPublicationsPendingContent(tenantId, [{ id: a.mscId, fields: ["longDescription", "name"] }]);

  const r = await pubRow(a.pubId);
  expect(r.pendingAt).not.toBeNull();
  expect([...(r.pendingFields ?? [])].sort()).toEqual(["images", "longDescription", "name"]); // merge + dedup

  await clearPublicationPending(tenantId, a.pubId, r.pendingAt);
  const after = await pubRow(a.pubId);
  expect(after.pendingAt).toBeNull();
  expect(after.pendingFields).toBeNull();
});

test("Güncelleme Sırası (listPendingSyncQueue): backoff'takiler de GÖRÜNÜR — kullanıcı 'kayboldu' sanmasın", async () => {
  const { markPublicationsPendingSync, bumpPublicationSyncAttempt, listPendingSyncQueue } = await import("../src/index");
  const a = await mkPub("PS-QUEUE");

  await markPublicationsPendingSync(tenantId, [a.mscId]);
  await bumpPublicationSyncAttempt(tenantId, a.pubId); // backoff'a girdi (seçim listesinden düşer)

  // Seçim listesi (gönderim) onu beklemeye aldı ama KUYRUK GÖRÜNÜMÜ göstermeye devam eder.
  const queue = await listPendingSyncQueue(tenantId, 200);
  const mine = queue.find((r) => r.pubId === a.pubId);
  expect(mine).toBeDefined();
  expect(mine!.syncAttempts).toBe(1);
  expect(mine!.name).toBe("Ürün PS-QUEUE");
  expect(mine!.channelName).toBe("Site");
});
