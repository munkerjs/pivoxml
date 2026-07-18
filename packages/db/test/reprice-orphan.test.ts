import { beforeAll, afterAll, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-reprice", status: "active" }).returning();
  tenantId = t.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

async function mkRule(active: boolean): Promise<string> {
  const { createRepricingRule, updateRepricingRule } = await import("../src/repricing-rules");
  const { id } = await createRepricingRule(tenantId, { name: "Kural" });
  if (!active) await updateRepricingRule(tenantId, id, { isActive: false });
  return id;
}
async function mkCard(repricePrice: string | null, ruleId: string | null): Promise<string> {
  const { schema } = await import("../src/index");
  const [m] = await h.db.insert(schema.masterStockCards).values({
    tenantId, name: "Kart", listPrice: "89.78", stock: 1,
    marginType: "fixed", marginValue: "1", repricePrice, repriceRuleId: ruleId,
  }).returning();
  return m.id;
}
async function repriceOf(id: string): Promise<string | null> {
  const { schema } = await import("../src/index");
  const [m] = await h.db.select().from(schema.masterStockCards).where(eq(schema.masterStockCards.id, id));
  return m.repricePrice;
}

test("clearOrphanReprices üç geçersiz durumu da temizler; AKTİF kuralınkine dokunmaz", async () => {
  const { clearOrphanReprices } = await import("../src/repricing-rules");
  const activeRule = await mkRule(true);
  const passiveRule = await mkRule(false);

  const orphanNoRule = await mkCard("94.27", null);              // 1) repriceRuleId null
  const orphanDeleted = await mkCard("94.27", crypto.randomUUID()); // 2) kural yok (rastgele id)
  const orphanPassive = await mkCard("94.27", passiveRule);      // 3) kural pasif
  const valid = await mkCard("94.27", activeRule);               // aktif → korunmalı

  const { affectedMscIds } = await clearOrphanReprices(tenantId);
  expect(affectedMscIds.sort()).toEqual([orphanNoRule, orphanDeleted, orphanPassive].sort());

  expect(await repriceOf(orphanNoRule)).toBeNull();
  expect(await repriceOf(orphanDeleted)).toBeNull();
  expect(await repriceOf(orphanPassive)).toBeNull();
  expect(await repriceOf(valid)).toBe("94.2700"); // aktif kural → dokunulmadı
});

test("updateRepricingRule: kural PASİF yapılınca o kuralın repricePrice'ları temizlenir", async () => {
  const { updateRepricingRule } = await import("../src/repricing-rules");
  const rule = await mkRule(true);
  const card = await mkCard("94.27", rule);

  const { affectedMscIds } = await updateRepricingRule(tenantId, rule, { isActive: false });
  expect(affectedMscIds).toEqual([card]);
  expect(await repriceOf(card)).toBeNull(); // baz fiyata (Ekstra Kâr dahil) döndü
});

test("updateRepricingRule: kural AKTİF kalınca (ör. isim değişimi) repricePrice korunur", async () => {
  const { updateRepricingRule } = await import("../src/repricing-rules");
  const rule = await mkRule(true);
  const card = await mkCard("94.27", rule);

  const { affectedMscIds } = await updateRepricingRule(tenantId, rule, { name: "Yeni ad" });
  expect(affectedMscIds).toEqual([]);
  expect(await repriceOf(card)).toBe("94.2700");
});
