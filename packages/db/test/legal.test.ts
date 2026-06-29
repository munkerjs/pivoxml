import { beforeAll, afterAll, expect, test } from "vitest";
import { startTestDb, type TestDb } from "./helpers/pgContainer";

let h: TestDb;
beforeAll(async () => { h = await startTestDb(); }, 120_000);
afterAll(async () => { await h.stop(); });

test("upsert creates then updates same docType row", async () => {
  const { upsertLegalDocument, getLegalDocument } = await import("../src/legal");
  await upsertLegalDocument({ docType: "kvkk", title: "KVKK", version: "1.0", bodyHtml: "<p>v1</p>", isPublished: false }, h.db);
  let row = await getLegalDocument("kvkk", h.db);
  expect(row?.bodyHtml).toBe("<p>v1</p>");
  expect(row?.isPublished).toBe(false);

  await upsertLegalDocument({ docType: "kvkk", title: "KVKK", version: "1.1", bodyHtml: "<p>v2</p>", isPublished: true }, h.db);
  row = await getLegalDocument("kvkk", h.db);
  expect(row?.bodyHtml).toBe("<p>v2</p>");
  expect(row?.version).toBe("1.1");
  expect(row?.isPublished).toBe(true);
  expect(row?.publishedAt).toBeTruthy();
});

test("getPublished only returns published docs", async () => {
  const { upsertLegalDocument, getPublishedLegalDocument } = await import("../src/legal");
  await upsertLegalDocument({ docType: "privacy", title: "Gizlilik", version: "1.0", bodyHtml: "<p>draft</p>", isPublished: false }, h.db);
  expect(await getPublishedLegalDocument("privacy", h.db)).toBeUndefined();
  await upsertLegalDocument({ docType: "privacy", title: "Gizlilik", version: "1.0", bodyHtml: "<p>live</p>", isPublished: true }, h.db);
  const pub = await getPublishedLegalDocument("privacy", h.db);
  expect(pub?.bodyHtml).toBe("<p>live</p>");
});

test("list returns all stored docs", async () => {
  const { listLegalDocuments } = await import("../src/legal");
  const rows = await listLegalDocuments(h.db);
  expect(rows.length).toBeGreaterThanOrEqual(2);
});
