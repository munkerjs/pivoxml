import { expect, test } from "vitest";
import { streamProducts } from "./xmlStream";
import { flatten, parseProducts, decodeXml, sniffXmlCharset, sanitizeXmlText } from "./xml";

function bytesToWebStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i >= bytes.length) { controller.close(); return; }
      controller.enqueue(bytes.slice(i, i + 16)); i += 16;
    },
  });
}
function toWebStream(s: string): ReadableStream<Uint8Array> {
  // 16 byte'lık parçalara böl — chunk sınırlarının ortasında etiket bölünmesini test eder.
  return bytesToWebStream(new TextEncoder().encode(s));
}
/** Metni UTF-16LE (isteğe bağlı BOM) baytlarına çevirir — Aksel gibi yanlış-bildirilmiş kodlamayı simüle eder. */
function toUtf16LeBytes(s: string, bom = true): Uint8Array {
  const arr = new Uint8Array((s.length + (bom ? 1 : 0)) * 2);
  let o = 0;
  if (bom) { arr[o++] = 0xff; arr[o++] = 0xfe; }
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); arr[o++] = c & 0xff; arr[o++] = (c >> 8) & 0xff; }
  return arr;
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

// Aksel gibi feed'ler: başlıkta encoding="utf-8" der ama dosya UTF-16LE baytlıdır.
// Varsayılan UTF-8 çözümü yapıyı bozup ayrıştırıcıyı çökertiyordu; BOM/desen sezerek doğru çözmeli.
const AKSEL_XML = `<?xml version="1.0" encoding="utf-8"?><ArrayOfXMLWEBDATA><XMLWEBDATA><STOK_KODU>11001</STOK_KODU><FIYAT>2,22</FIYAT><FIYAT_BIRIM>USD</FIYAT_BIRIM><BAKIYE>1550</BAKIYE></XMLWEBDATA><XMLWEBDATA><STOK_KODU>11002</STOK_KODU><FIYAT>3,10</FIYAT><FIYAT_BIRIM>USD</FIYAT_BIRIM><BAKIYE>5</BAKIYE></XMLWEBDATA></ArrayOfXMLWEBDATA>`;

test("sniffXmlCharset UTF-16LE'yi BOM'dan tanır, decodeXml BOM'u ayıklar", () => {
  const bytes = toUtf16LeBytes(AKSEL_XML);
  expect(sniffXmlCharset(bytes)).toBe("utf-16le");
  expect(decodeXml(bytes)).toBe(AKSEL_XML); // BOM ayıklanmış, orijinal metin
  // BOM'suz UTF-16 de sezilmeli (null-bayt deseni)
  expect(sniffXmlCharset(toUtf16LeBytes(AKSEL_XML, false))).toBe("utf-16le");
});

test("streamProducts UTF-16 (encoding='utf-8' bildiren) feed'i çözer, çökmez", async () => {
  const got: Record<string, unknown>[] = [];
  await streamProducts(bytesToWebStream(toUtf16LeBytes(AKSEL_XML)), "XMLWEBDATA", (p) => { got.push(p); });
  expect(got.length).toBe(2);
  expect(got[0].STOK_KODU).toBe("11001");
  expect(got[1].BAKIYE).toBe("5");
});

test("prolog'daki bildirilen TR kodlaması (ISO-8859-9) onurlandırılır", () => {
  // ISO-8859-9 tek-baytları: Ş=0xDE, ş=0xFE. Prolog ASCII olduğundan char kodları aynen.
  const prolog = `<?xml version="1.0" encoding="ISO-8859-9"?><r><n>`, suffix = `</n></r>`;
  const bytes = new Uint8Array([
    ...[...prolog].map((c) => c.charCodeAt(0)),
    0xde, 0x69, 0xfe, 0x65, // Ş i ş e
    ...[...suffix].map((c) => c.charCodeAt(0)),
  ]);
  expect(sniffXmlCharset(bytes)).toBe("iso-8859-9");
  expect(decodeXml(bytes)).toContain("Şişe"); // UTF-8 çözülseydi bozuk çıkardı
});

test("uydurma/desteklenmeyen kodlama etiketi güvenle UTF-8'e düşer", () => {
  const bytes = new TextEncoder().encode(`<?xml version="1.0" encoding="uydurma-kodlama"?><r/>`);
  expect(sniffXmlCharset(bytes)).toBe("utf-8");
});

test("sanitizeXmlText yasak kontrol karakterlerini atar, tab/newline'ı korur", () => {
  // \x00 ve \x0B yasak → atılır; \x09(tab) ve \n izinli → korunur.
  expect(sanitizeXmlText("a\x00b\tc\x0Bd\ne")).toBe("ab\tcd\ne");
});

test("ham kontrol karakteri içeren feed temizlenip ayrıştırılır (disallowed character çökmesi yok)", async () => {
  // \x0B ve \x1A XML 1.0'da yasak; sanitize olmadan saxes 'disallowed character' fırlatır.
  const xml = `<r><p><sku>A\x0B1</sku><name>Ka\x1Ape</name></p></r>`;
  const got: Record<string, unknown>[] = [];
  await streamProducts(toWebStream(xml), "p", (o) => { got.push(o); });
  expect(got.length).toBe(1);
  expect(got[0].sku).toBe("A1");
  expect(got[0].name).toBe("Kape");
});
