import { describe, expect, it } from "vitest";
import { applyProductCard, blurbFromQuote, imageHeadings, insertFigureAfterHeading, productCardHtml } from "./productCard";

const P = { name: "Canon PG-46 / CL-56 Set", url: "https://faks.test/urun/canon-set/", image: "https://faks.test/img/a.jpg" };

describe("productCardHtml", () => {
  it("görsel, ad ve düğme içerir; kaçışlı", () => {
    const h = productCardHtml({ ...P, name: 'A "B" <C>', blurb: "Kısa öneri" });
    expect(h).toContain('class="pm-blog-product"');
    expect(h).toContain('src="https://faks.test/img/a.jpg"');
    expect(h).toContain("pm-btn pm-btn--primary");
    expect(h).toContain("A &quot;B&quot; &lt;C&gt;");
    expect(h).toContain("Kısa öneri");
  });
  it("görsel yoksa img yok", () => expect(productCardHtml({ ...P, image: null })).not.toContain("<img"));
});

describe("applyProductCard", () => {
  it("AI'ın öneri kutusunu kartla değiştirir ve açıklamayı korur", () => {
    const html = `<h2>Giriş</h2><p>x</p><blockquote><p><strong>${P.name}</strong> — Pixma serisi için ideal set.</p><p><a href="${P.url}">Ürünü İncele →</a></p></blockquote><h2>Sonuç</h2><p>y</p>`;
    const out = applyProductCard(html, P);
    expect(out).not.toContain("<blockquote");
    expect(out).toContain("Pixma serisi için ideal set.");
    expect(out.indexOf("pm-blog-product")).toBeLessThan(out.indexOf("<h2>Sonuç"));
  });
  it("kutu yoksa Sonuç'un önüne ekler", () => {
    const out = applyProductCard(`<h2>A</h2><p>x</p><h2>Sonuç</h2><p>y</p>`, P);
    expect(out.indexOf("pm-blog-product")).toBeLessThan(out.indexOf("<h2>Sonuç"));
  });
  it("kapanış yoksa sona", () => expect(applyProductCard(`<p>x</p>`, P).endsWith("</div></div>")).toBe(true));
});

it("blurbFromQuote ad önekini ve bağlantıyı atar", () => {
  expect(blurbFromQuote(`<p><strong>${P.name}</strong> — ideal set.</p><p><a href="#">Ürünü İncele →</a></p>`, P.name)).toBe("ideal set.");
});

describe("görsel yerleşimi", () => {
  const html = `<h2>Bir</h2><p>a</p><h2>İki</h2><p>b</p><h2>Üç</h2><p>c</p><h2>Dört</h2><p>d</p><h2>Sonuç</h2><p>e</p>`;
  it("kapanışı atlayıp eşit aralıklı seçer", () => {
    const hs = imageHeadings(html, 2);
    expect(hs).toHaveLength(2);
    expect(hs).not.toContain("Sonuç");
  });
  it("başlığın altına figure ekler", () => {
    const out = insertFigureAfterHeading(html, "İki", { url: "https://x/i.jpg", alt: "alt" });
    expect(out).toContain('<h2>İki</h2>\n<figure class="wp-block-image size-large"><img src="https://x/i.jpg"');
  });
});
