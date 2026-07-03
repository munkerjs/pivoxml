import { expect, test } from "vitest";
import { streamProducts } from "./xmlStream";
import { flatten, parseProducts } from "./xml";

function toWebStream(s: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  // 16 byte'lık parçalara böl — chunk sınırlarının ortasında etiket bölünmesini test eder.
  const bytes = enc.encode(s);
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i >= bytes.length) { controller.close(); return; }
      controller.enqueue(bytes.slice(i, i + 16)); i += 16;
    },
  });
}

const XML = `<Root><Products>
  <Product><Sku>SKU1</Sku><Name><![CDATA[Kupa Mavi]]></Name><Price unit="USD">100,50</Price>
    <Images><Image>a.jpg</Image><Image>b.jpg</Image></Images></Product>
  <Product><Sku>SKU2</Sku><Name>Kupa Kırmızı</Name><Price unit="TRY">80</Price></Product>
</Products></Root>`;

test("streamProducts FXP ile parite ürünler üretir (CDATA dahil)", async () => {
  const got: Record<string, unknown>[] = [];
  await streamProducts(toWebStream(XML), "Product", (p) => { got.push(p); });
  expect(got.length).toBe(2);
  // CDATA içeriği düz metin gibi yakalanmalı.
  expect(got[0].Name).toBe("Kupa Mavi");

  const fxp = parseProducts(XML, "Root.Products.Product", 100).products;
  expect(fxp.length).toBe(2);
  for (let i = 0; i < 2; i++) {
    const a = flatten(got[i]).sort((x, y) => x.path.localeCompare(y.path));
    const b = [...fxp[i].fields].sort((x, y) => x.path.localeCompare(y.path));
    expect(a).toEqual(b);
  }
});
