import { describe, expect, it, vi } from "vitest";
import type { ChannelCredentials } from "@velocity/db";
const request = vi.hoisted(() => vi.fn());
vi.mock("../woo/client", () => ({ vstRequest: request }));
import { requireAskPriceSupport } from "./askPrice";
const credentials = {} as ChannelCredentials;
describe("ask price capability", () => {
  it("rejects missing plugin even when Woo API works", async () => {
    request.mockResolvedValueOnce(new Response("missing", { status: 404 }));
    await expect(requireAskPriceSupport("tenant", "missing", credentials)).rejects.toThrow("0.53.0");
  });
  it("rejects old version status that lacks the capability", async () => {
    request.mockResolvedValueOnce(Response.json({ version: "0.52.0" }));
    await expect(requireAskPriceSupport("tenant", "old", credentials)).rejects.toThrow("Fiyat Sorunuz");
  });
  it("accepts explicit capability without trusting version text", async () => {
    request.mockResolvedValueOnce(Response.json({ ask_price_when_out_of_stock: true }));
    await expect(requireAskPriceSupport("tenant", "new", credentials)).resolves.toBeUndefined();
  });
});
