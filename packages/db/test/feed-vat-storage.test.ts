import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";
import { createFeed, updateFeed, getFeed } from "../src/feeds";
import { createSupplier } from "../src/suppliers";
import { bulkUpsertFeedProducts, getFeedProduct, bulkUpdateVolatileIfExists } from "../src/feeds-products";
import { reparseFeedPrices } from "../src/feeds-audit";
import { schema } from "../src/index";
import { randomUUID } from "node:crypto";
let h: TestDb | undefined;
let tid: string, fid: string;
beforeAll(async () => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  h = await startTestDb();
  const [t] = await h.db.insert(schema.tenants).values({name:"VAT test",slug:"vat-test",status:"active"}).returning();
  tid=t.id;
  const supplier = await createSupplier(tid,{name:"VAT supplier"});
  const f = await createFeed(tid,{name:"VAT feed",supplierId:supplier.id});
  fid=f.id;
});
afterAll(async () => { await h?.stop(); });
test("varsayılan kapalı; dahil fiyat tekrar hesaplamada bir kez ayrıştırılır ve geçersiz KDV fiyatı korur", async () => {
  expect((await getFeed(tid,fid))?.pricesIncludeVat).toBe(false);
  await updateFeed(tid,fid,{pricesIncludeVat:true});
  expect((await getFeed(tid,fid))?.pricesIncludeVat).toBe(true);
  await bulkUpsertFeedProducts(tid,[
    {feedId:fid,matchValue:"GOOD",price:"120",priceConverted:"4800",priceRaw:"120",currency:"USD",vat:"20",stock:5},
    {feedId:fid,matchValue:"BAD",price:"70",priceConverted:"70",priceRaw:"120",currency:"TRY",vat:null,stock:5},
  ]);
  const r = await reparseFeedPrices(tid,fid);
  expect(r.updated).toBe(1); expect(r.invalidVat).toBe(1);
  const rows = await h!.db.select().from(schema.feedProducts);
  const good = rows.find(r=>r.matchValue==="GOOD")!;
  expect(Number(good.price)).toBe(100); expect(Number(good.priceConverted)).toBe(4000); expect(good.priceRaw).toBe("120");
  expect(Number(rows.find(r=>r.matchValue==="BAD")!.price)).toBe(70);
  expect((await reparseFeedPrices(tid,fid)).updated).toBe(0);
  const runId = randomUUID();
  await bulkUpdateVolatileIfExists(tid,fid,[{matchValue:"GOOD",price:null,priceConverted:null,stock:7}],runId);
  const after = await getFeedProduct(tid,good.id);
  expect(Number(after?.price)).toBe(100); expect(after?.stock).toBe(7);
  await updateFeed(tid,fid,{pricesIncludeVat:false});
  await reparseFeedPrices(tid,fid);
  expect(Number((await getFeedProduct(tid,good.id))?.price)).toBe(120);
});
