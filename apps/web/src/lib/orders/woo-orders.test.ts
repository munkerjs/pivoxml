import { beforeEach, expect, test, vi } from "vitest";
import type { ChannelCredentials } from "@velocity/db";
import { wooRequest } from "../woo/client";
import { fetchWooOrderRecords } from "./woo-orders";

vi.mock("../woo/client", () => ({ wooRequest: vi.fn() }));
const request = vi.mocked(wooRequest);
const credentials = {} as ChannelCredentials;
const since = new Date("2026-09-01T09:00:00Z");
beforeEach(() => { request.mockReset(); });

test("includes an old cancelled order reopened inside the modification window", async () => {
  const reopened = { id: 10, status: "processing", date_created_gmt: "2025-01-01T00:00:00", date_modified_gmt: "2026-09-30T10:00:00" };
  request.mockImplementation(async (_c, path) => {
    const q = new URL(path, "https://shop.test").searchParams;
    // Oluşturulma tarihine göre okuyan eski sorgu bu siparişi kaçırır.
    return Response.json(q.get("modified_after") === "2026-09-01T09:00:00.000Z" && !q.has("after") && q.get("dates_are_gmt") === "true" ? [reopened] : []);
  });
  expect(await fetchWooOrderRecords(credentials, since)).toEqual([reopened]);
});

test("reads all pages beyond the old 300 order limit", async () => {
  const rows = Array.from({ length: 405 }, (_, i) => ({ id: i + 1, status: "completed" }));
  request.mockImplementation(async (_c, path) => {
    const page = Number(new URL(path, "https://shop.test").searchParams.get("page"));
    return Response.json(rows.slice((page - 1) * 100, page * 100), { headers: { "X-WP-TotalPages": "5" } });
  });
  expect(await fetchWooOrderRecords(credentials, since)).toEqual(rows);
});

test.each([401, 429, 500])("HTTP %i cannot masquerade as an empty successful sync", async (status) => {
  request.mockResolvedValue(Response.json({ code: "woo_error", message: "remote error" }, { status }));
  await expect(fetchWooOrderRecords(credentials, since)).rejects.toThrow(String(status));
});

test("failure on a later page rejects the entire fetch, not partial success", async () => {
  request.mockResolvedValueOnce(Response.json(Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }))));
  request.mockResolvedValueOnce(Response.json({}, { status: 503 }));
  await expect(fetchWooOrderRecords(credentials, since)).rejects.toThrow("503");
});

test("a malformed success payload is not accepted as an empty collection", async () => {
  request.mockResolvedValue(Response.json({ error: "invalid payload" }));
  await expect(fetchWooOrderRecords(credentials, since)).rejects.toThrow();
});

test("uses total pages to finish an exact full last page without an invalid next request", async () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
  request.mockResolvedValueOnce(Response.json(rows, { headers: { "X-WP-TotalPages": "1" } }));
  request.mockRejectedValue(new Error("out of bounds"));
  expect(await fetchWooOrderRecords(credentials, since)).toEqual(rows);
});

test("finishes pagination without total headers", async () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
  request.mockResolvedValueOnce(Response.json(rows));
  request.mockResolvedValueOnce(Response.json([{ id: 101 }]));
  expect(await fetchWooOrderRecords(credentials, since)).toEqual([...rows, { id: 101 }]);
});

test("repeating a full page fails instead of looping or reporting completion", async () => {
  request.mockImplementation(async () => Response.json(Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }))));
  await expect(fetchWooOrderRecords(credentials, since)).rejects.toThrow("ilerlemiyor");
});

test("a valid empty result stays a successful empty result", async () => {
  request.mockResolvedValue(Response.json([], { headers: { "X-WP-TotalPages": "0" } }));
  expect(await fetchWooOrderRecords(credentials, since)).toEqual([]);
});
