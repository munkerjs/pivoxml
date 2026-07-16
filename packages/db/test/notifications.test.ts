import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let userA = "";
let userB = "";

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-notif", status: "active" }).returning();
  tenantId = t.id;
  // Aynı üyelikte İKİ kullanıcı: "sil" düğmesinin diğerini etkilememesi asıl sınav.
  const [a] = await h.db.insert(schema.users).values({ email: "a@acme.test" }).returning();
  const [b] = await h.db.insert(schema.users).values({ email: "b@acme.test" }).returning();
  userA = a.id; userB = b.id;
  await h.db.insert(schema.memberships).values([
    { tenantId, userId: userA, role: "owner" },
    { tenantId, userId: userB, role: "operator" },
  ]);
}, 120_000);
afterAll(async () => { await h.stop(); });

test("hepsini sil: yalnız o kullanıcıdan siler, tenant geneli bildirim diğerinde DURUR", async () => {
  const { createNotification, listMyNotificationsPage, unreadNotificationCount, dismissAllNotifications } =
    await import("../src/notifications");

  // 1 tenant-geneli (herkes görür) + A'ya özel 1 + B'ye özel 1
  await createNotification(tenantId, { title: "Herkese", body: "tenant geneli" });
  await createNotification(tenantId, { userId: userA, title: "A'ya özel" });
  await createNotification(tenantId, { userId: userB, title: "B'ye özel" });

  // Başlangıç: A 2 (genel + kendi), B 2 (genel + kendi)
  expect((await listMyNotificationsPage(tenantId, userA, 0, 20)).total).toBe(2);
  expect((await listMyNotificationsPage(tenantId, userB, 0, 20)).total).toBe(2);
  expect(await unreadNotificationCount(tenantId, userA)).toBe(2);

  // A hepsini siler
  const removed = await dismissAllNotifications(tenantId, userA);
  expect(removed).toBe(2);

  // A'nın listesi boş VE okunmamış rozeti sıfır
  const afterA = await listMyNotificationsPage(tenantId, userA, 0, 20);
  expect(afterA.total).toBe(0);
  expect(afterA.rows).toHaveLength(0);
  expect(await unreadNotificationCount(tenantId, userA)).toBe(0);

  // ASIL MESELE: B hiçbir şey kaybetmedi — tenant geneli bildirim onda duruyor.
  const afterB = await listMyNotificationsPage(tenantId, userB, 0, 20);
  expect(afterB.total).toBe(2);
  expect(afterB.rows.map((r) => r.title).sort()).toEqual(["B'ye özel", "Herkese"]);
  expect(await unreadNotificationCount(tenantId, userB)).toBe(2);
});

test("silmek geçmişi kapatmaz: sonradan gelen yeni bildirim yine görünür", async () => {
  const { createNotification, listMyNotificationsPage, unreadNotificationCount, dismissAllNotifications } =
    await import("../src/notifications");

  await dismissAllNotifications(tenantId, userA); // temiz sayfa
  expect((await listMyNotificationsPage(tenantId, userA, 0, 20)).total).toBe(0);

  await createNotification(tenantId, { title: "Yeni duyuru" });
  const after = await listMyNotificationsPage(tenantId, userA, 0, 20);
  expect(after.total).toBe(1);
  expect(after.rows[0].title).toBe("Yeni duyuru");
  expect(await unreadNotificationCount(tenantId, userA)).toBe(1);
});

test("iki kez silmek güvenli (idempotent) ve ikinci seferde 0 döner", async () => {
  const { dismissAllNotifications, listMyNotificationsPage } = await import("../src/notifications");

  const first = await dismissAllNotifications(tenantId, userA);
  expect(first).toBeGreaterThan(0);
  const second = await dismissAllNotifications(tenantId, userA);
  expect(second).toBe(0); // "Silinecek bildirim yoktu" mesajı buna dayanıyor
  expect((await listMyNotificationsPage(tenantId, userA, 0, 20)).total).toBe(0);
});
