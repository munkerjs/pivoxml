import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-show", status: "active" }).returning();
  tenantId = t.id;

  // Fiyat bandı p10–p90 üzerinden kurulur. Kataloğun tamamı (23 satır) hesaba girdiği için
  // gerçek band ≈ [3.2, 17.8] → uçlardaki 1,2,3₺ ile 18,19,20₺ bandın DIŞINDA kalır.
  const rows = [];
  for (let i = 1; i <= 20; i++) {
    rows.push({
      tenantId, name: `Iyi ${i}`, sku: `G${i}`, brand: "Marka",
      listPrice: String(i), stock: 10, published: true,
    });
  }
  // Stoklu ama markasız (orta kademe olmalı)
  rows.push({ tenantId, name: "Markasiz", sku: "NB", brand: null, listPrice: "10", stock: 10, published: true });
  // Stoksuzlar — fiyatı/markası MÜKEMMEL: yine de en sonda olmalılar.
  // (master_stock_cards.stock NOT NULL; null stok yalnız feed_products tarafında mümkün.)
  rows.push({ tenantId, name: "Stoksuz A", sku: "Z1", brand: "Marka", listPrice: "10", stock: 0, published: true });
  rows.push({ tenantId, name: "Stoksuz B", sku: "Z2", brand: "Marka", listPrice: "11", stock: 0, published: true });
  await h.db.insert(schema.masterStockCards).values(rows as never);
}, 120_000);
afterAll(async () => { await h.stop(); });

const ALL = { pageIndex: 0, pageSize: 100 };

test("stoksuzlar HER ZAMAN en sonda — fiyatı/markası kusursuz olsa bile", async () => {
  const { listMasterStockCardsPage } = await import("../src/msc");
  const { rows } = await listMasterStockCardsPage(tenantId, { ...ALL, shuffleSeed: "seed-a" });

  expect(rows).toHaveLength(23);
  const lastTwo = rows.slice(-2).map((r) => r.name).sort();
  expect(lastTwo).toEqual(["Stoksuz A", "Stoksuz B"]);
  // Markasız ama STOKLU ürün, stoksuzların üstünde: stok kademesi marka eksiğini yener.
  const at = (n: string) => rows.findIndex((r) => r.name === n);
  expect(at("Markasiz")).toBeLessThan(at("Stoksuz A"));
  expect(at("Markasiz")).toBeLessThan(at("Stoksuz B"));
  // ...ama bandın içindeki tam ürünlerin altında.
  expect(at("Iyi 10")).toBeLessThan(at("Markasiz"));
});

test("uçtaki fiyatlar (en ucuz %10 / en pahalı %10) bandın dışında → orta kademeye düşer", async () => {
  const { listMasterStockCardsPage } = await import("../src/msc");
  const { rows } = await listMasterStockCardsPage(tenantId, { ...ALL, shuffleSeed: "seed-a" });

  // 23 fiyatın gerçek bandı p10≈3.2 – p90≈17.8 → uçlardaki 1,2,3₺ ve 18,19,20₺ dışarıda.
  // Sabit indeks yerine ANLAM doğrulanıyor: uçtakiler ortadakilerden SONRA gelmeli.
  const at = (n: string) => rows.findIndex((r) => r.name === n);
  for (const uc of ["Iyi 1", "Iyi 2", "Iyi 3", "Iyi 18", "Iyi 19", "Iyi 20"]) {
    expect.soft(at("Iyi 10"), `${uc} bandın dışında kalmalı`).toBeLessThan(at(uc));
  }
  // Bandın içindekiler kendi aralarında karışık ama hepsi uçlardan önce.
  const bandIci = ["Iyi 4", "Iyi 10", "Iyi 17"].map(at);
  const bandDisi = ["Iyi 1", "Iyi 20"].map(at);
  expect(Math.max(...bandIci)).toBeLessThan(Math.min(...bandDisi));
});

test("seed sayfalamayı BOZMAZ: sayfa 1+2 birleşince tekrar/eksik yok", async () => {
  const { listMasterStockCardsPage } = await import("../src/msc");
  // Asıl tuzak buydu: ORDER BY random() olsaydı her istek yeniden karılır,
  // 2. sayfada bazı ürünler tekrarlanır bazıları hiç görünmezdi.
  const p1 = await listMasterStockCardsPage(tenantId, { pageIndex: 0, pageSize: 10, shuffleSeed: "seed-a" });
  const p2 = await listMasterStockCardsPage(tenantId, { pageIndex: 1, pageSize: 10, shuffleSeed: "seed-a" });
  const p3 = await listMasterStockCardsPage(tenantId, { pageIndex: 2, pageSize: 10, shuffleSeed: "seed-a" });

  const ids = [...p1.rows, ...p2.rows, ...p3.rows].map((r) => r.id);
  expect(ids).toHaveLength(23);
  expect(new Set(ids).size).toBe(23); // tek bir tekrar bile yok
  expect(p1.total).toBe(23);
});

test("aynı seed → aynı sıra (tutarlı); farklı seed → farklı sıra (gerçekten karışıyor)", async () => {
  const { listMasterStockCardsPage } = await import("../src/msc");
  const a1 = await listMasterStockCardsPage(tenantId, { ...ALL, shuffleSeed: "seed-a" });
  const a2 = await listMasterStockCardsPage(tenantId, { ...ALL, shuffleSeed: "seed-a" });
  const b1 = await listMasterStockCardsPage(tenantId, { ...ALL, shuffleSeed: "seed-b" });

  expect(a2.rows.map((r) => r.id)).toEqual(a1.rows.map((r) => r.id));
  expect(b1.rows.map((r) => r.id)).not.toEqual(a1.rows.map((r) => r.id));
  // Karışsa da kademeler korunur: stoksuzlar seed ne olursa olsun sonda.
  expect(b1.rows.slice(-2).map((r) => r.name).sort()).toEqual(["Stoksuz A", "Stoksuz B"]);
});

test("kullanıcı bir sütuna göre sıralarsa vitrin devre dışı kalır (kullanıcı kazanır)", async () => {
  const { listMasterStockCardsPage } = await import("../src/msc");
  const { rows } = await listMasterStockCardsPage(tenantId, {
    ...ALL, shuffleSeed: "seed-a", sort: { id: "listPrice", desc: false },
  });
  const prices = rows.map((r) => Number(r.listPrice));
  expect(prices).toEqual([...prices].sort((x, y) => x - y)); // artan fiyat — karışık değil
});

test("hasDiscount: iskonto TANIMLI ürünleri süzer (discount1..5'ten en az biri > 0)", async () => {
  const { schema } = await import("../src/index");
  const { listMasterStockCardsPage } = await import("../src/msc");

  await h.db.insert(schema.masterStockCards).values([
    // 5 slotun her biri tek başına yeterli olmalı → hepsi ayrı ayrı sınanıyor.
    { tenantId, name: "Isk1", sku: "D1", listPrice: "10", stock: 1, discount1: "5" },
    { tenantId, name: "Isk5", sku: "D5", listPrice: "10", stock: 1, discount5: "9" },
    // Sıfır iskonto "tanımlı" DEĞİLDİR — aksi halde tüm katalog eşleşirdi.
    { tenantId, name: "IskSifir", sku: "D0", listPrice: "10", stock: 1, discount1: "0" },
  ] as never);

  const { rows } = await listMasterStockCardsPage(tenantId, {
    pageIndex: 0, pageSize: 100, filters: { hasDiscount: true },
  });
  const names = rows.map((r) => r.name).sort();
  expect(names).toEqual(["Isk1", "Isk5"]);
  expect(names).not.toContain("IskSifir");
});
