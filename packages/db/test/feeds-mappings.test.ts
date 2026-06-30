import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
let tenantId = "";
let feedId = "";
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const { schema } = await import("../src/index");
  const [t] = await h.db.insert(schema.tenants).values({ name: "Acme", slug: "acme-map", status: "active" }).returning();
  tenantId = t.id;
  const { createSupplier } = await import("../src/suppliers");
  const s = await createSupplier(tenantId, { name: "Tedarikçi" });
  const { createFeed } = await import("../src/feeds");
  const f = await createFeed(tenantId, { name: "Feed", supplierId: s.id });
  feedId = f.id;
}, 120_000);
afterAll(async () => { await h.stop(); });

test("field mapping create/list/update/delete (tenant-scoped)", async () => {
  const { createMapping, listMappings, updateMapping, deleteMappings } = await import("../src/feeds-mappings");
  const m = await createMapping(tenantId, {
    feedId, targetField: "price", sourcePath: "Product.Price", isAttribute: false,
    multiValueStrategy: "first", transforms: ["comma_to_dot", "round2"], required: true, sortOrder: 1,
  });
  expect(m.id).toBeTruthy();
  expect(m.transforms).toEqual(["comma_to_dot", "round2"]);

  const list = await listMappings(tenantId, feedId);
  expect(list).toHaveLength(1);
  expect(list[0].targetField).toBe("price");
  expect(list[0].required).toBe(true);

  await updateMapping(tenantId, m.id, { defaultValue: "0", required: false });
  const after = await listMappings(tenantId, feedId);
  expect(after[0].defaultValue).toBe("0");
  expect(after[0].required).toBe(false);

  await deleteMappings(tenantId, [m.id]);
  expect(await listMappings(tenantId, feedId)).toHaveLength(0);
});
