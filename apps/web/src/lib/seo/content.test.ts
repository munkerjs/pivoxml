import { expect, it } from "vitest";
import type { SeoPlanConfig, SeoProductSnapshot } from "@velocity/db";
import {
  buildSeoPrompt,
  estimateSeoPlan,
  validateSeoContent,
  selectedSeoFields,
} from "./content";
import { product, config } from "./testFixtures";
it("field selection never overwrites filled field under fill_empty", () => {
  expect(selectedSeoFields(product, config)).toEqual([
    "longDescription",
    "metaDescription",
  ]);
});
it("supplier reference independent of fields being overwritten", () => {
  const p = buildSeoPrompt(product, config);
  expect(p.user).toContain("80 gram 500 yaprak");
  expect(p.user).toContain("Mevcut 500 yaprak");
  expect(p.user).toContain("Sade Türkçe yaz");
  expect(
    buildSeoPrompt(product, { ...config, useSupplierSource: false }).user
  ).not.toContain("80 gram");
});
it("rejects unknown fields and truncated JSON instead of silently saving", () => {
  expect(() =>
    validateSeoContent('{"longDescription":"x"', product, config)
  ).toThrow();
  expect(() =>
    validateSeoContent(
      JSON.stringify({ content: { stock: 500 }, conflicts: [] }),
      product,
      config
    )
  ).toThrow();
});
it("conflicting source facts are routed to review", () => {
  expect(() =>
    validateSeoContent(
      JSON.stringify({
        content: {},
        conflicts: ["Kaynak 250 yaprak, kart 500"],
      }),
      product,
      config
    )
  ).toThrow(/Çelişki/);
});
it("only selected complete fields accepted and HTML sanitized", () => {
  const out = validateSeoContent(
    JSON.stringify({
      content: {
        longDescription:
          "<h2>Kağıt</h2><p>500 yaprak</p><script>alert(1)</script>",
        metaDescription:
          "Kraf A4 kâğıdı, günlük ofis baskılarında kullanabileceğiniz 500 yapraklık paketiyle belgeleriniz için tercih edebilirsiniz.",
      },
      conflicts: [],
    }),
    product,
    config
  );
  expect(out.longDescription).not.toContain("script");
  expect(out.metaTitle).toBeUndefined();
});
it("empty selected fields mean no AI calls and no costs", () => {
  const r = estimateSeoPlan([product], {
    ...config,
    fields: { metaTitle: "fill_empty" },
  });
  expect(r.generationCount).toBe(0);
  expect(r.upperUsd).toBe(0);
});
it("analysis costs included and missing tariffs rejected", () => {
  expect(
    estimateSeoPlan([product], { ...config, method: "analyze_first" }).upperUsd
  ).toBeGreaterThan(estimateSeoPlan([product], config).upperUsd);
  expect(() =>
    estimateSeoPlan([product], {
      ...config,
      model: { ...config.model, inputUsdPerMillion: NaN },
    })
  ).toThrow();
});

it("blank legacy plans use the same default instructions as new plans", async () => {
  const { DEFAULT_SEO_PROMPT } = await import("./prompt");
  const result = buildSeoPrompt(product, {
    ...config,
    prompt: { text: "  ", version: 1 },
  });
  expect(JSON.parse(result.user).editorialInstructions).toBe(
    DEFAULT_SEO_PROMPT
  );
});
it("ürün adı: yalnız seçilince üretilir, düz metin ve makul uzunlukta olmalı", () => {
  const cfg = { ...config, fields: { name: "improve" as const } } as SeoPlanConfig;
  expect(selectedSeoFields(product, cfg)).toEqual(["name"]);
  expect(buildSeoPrompt(product, cfg).system).toContain("Google'da aranacak");
  expect(validateSeoContent('{"conflicts":[],"content":{"name":"  Kraf   A4 Fotokopi Kağıdı 80 g 500 Yaprak  "}}', product, cfg))
    .toEqual({ name: "Kraf A4 Fotokopi Kağıdı 80 g 500 Yaprak" });
  for (const bad of ["Kısa", "<b>Kraf A4 Fotokopi Kağıdı</b>", "Kraf A4 Kağıt https://x.com/kraf", "x".repeat(151)])
    expect(() => validateSeoContent(JSON.stringify({ conflicts: [], content: { name: bad } }), product, cfg)).toThrow();
});
it("rakip Google bağlamı (competitorSerp) yalnız verildiğinde istemde yer alır", () => {
  const ctx = { query: "a4 fotokopi kağıdı", ourPosition: null, competitors: [{ position: 1, domain: "rakip.com", title: "Rakip Başlık", snippet: "Rakip açıklama" }], titleLengthMedian: 12, snippetLengthMedian: 14, questions: [], relatedSearches: [] };
  const without = buildSeoPrompt(product, config);
  expect(JSON.parse(without.user).competitorSerp).toBeNull();
  const withSerp = buildSeoPrompt(product, config, undefined, ctx);
  expect(JSON.parse(withSerp.user).competitorSerp.competitors[0].domain).toBe("rakip.com");
  expect(withSerp.system).toContain("KOPYALAMA");
});
it("rakip bağlamı açık planın maliyet tahmini daha yüksektir", () => {
  const off = estimateSeoPlan([product], config);
  const on = estimateSeoPlan([product], { ...config, serp: { enabled: true } } as SeoPlanConfig);
  expect(on.upperUsd).toBeGreaterThan(off.upperUsd);
});
