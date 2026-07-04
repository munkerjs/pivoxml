import { expect, test } from "vitest";
import { channelOrdersEnabled } from "./ordersEnabled";

test("WooCommerce sitesi varsayılan olarak açık", () => {
  expect(channelOrdersEnabled({ type: "woocommerce", settings: {} })).toBe(true);
});

test("SmartStore sitesi varsayılan olarak kapalı", () => {
  expect(channelOrdersEnabled({ type: "smartstore", settings: {} })).toBe(false);
});

test("Açıkça enabled:true ise açık (tip fark etmez)", () => {
  expect(channelOrdersEnabled({ type: "smartstore", settings: { orders: { enabled: true } } })).toBe(true);
});

test("Açıkça enabled:false ise kapalı (tip fark etmez)", () => {
  expect(channelOrdersEnabled({ type: "woocommerce", settings: { orders: { enabled: false } } })).toBe(false);
});
