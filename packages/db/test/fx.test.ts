import { expect, test } from "vitest";
import { parseTcmbUsdTry, convertUsdToTry } from "../src/fx";

const SAMPLE = `<?xml version="1.0"?><Tarih_Date>
<Currency CrossOrder="0" Kod="USD" CurrencyCode="USD">
<ForexBuying>32.1000</ForexBuying><ForexSelling>32.5000</ForexSelling>
</Currency>
<Currency Kod="EUR" CurrencyCode="EUR"><ForexSelling>35.0000</ForexSelling></Currency>
</Tarih_Date>`;

test("parses USD ForexSelling from TCMB xml", () => {
  expect(parseTcmbUsdTry(SAMPLE)).toBeCloseTo(32.5, 4);
});

test("convert multiplies and rounds to 2 decimals", () => {
  expect(convertUsdToTry(29, 32.5)).toBe(942.5);
  expect(convertUsdToTry(10.005, 2)).toBe(20.01);
});
