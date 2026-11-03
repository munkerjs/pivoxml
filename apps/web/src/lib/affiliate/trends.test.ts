import { describe, it, expect } from "vitest";
import { newEntries, normalizeTrendCategory, trendKeywords, trendPath, isTrendList } from "./trends";
import { parseTrendPage } from "./trendsParse";

const esc = (o: unknown) => JSON.stringify(o).replace(/"/g, "&quot;");

// Gerçek amazon.com.tr kategori sayfasının (2026-11) sadeleştirilmiş yapısı.
const GRID = `
<div class="p13n-desktop-grid" data-client-recs-list="${esc([
  { id: "B0GCZGMSDT", metadataMap: { "render.zg.rank": "1", "render.zg.bsms.percentageChange": "" } },
  { id: "B0FP4XN8MN", metadataMap: { "render.zg.rank": "2", "render.zg.bsms.percentageChange": "1,234%" } },
  { id: "B0DXFDZ8QY", metadataMap: { "render.zg.rank": "3" } },
])}">
  <div id="gridItemRoot"><div data-asin="B0GCZGMSDT">
    <span class="zg-bdg-text">#1</span>
    <div class="zg-grid-general-faceout"><div id="B0GCZGMSDT" class="p13n-sc-uncoverable-faceout">
      <a href="/x/dp/B0GCZGMSDT/ref=zg"><img alt="Philips Espresso" src="https://images-eu.ssl-images-amazon.com/images/I/51wb2FzLg5L._AC_UL300_SR300,200_.jpg"></a>
      <a href="/x/dp/B0GCZGMSDT"><div class="_cDEzb_p13n-sc-css-line-clamp-3_g3dy1">Philips 5500 Serisi LatteGo Tam Otomatik Espresso Makinesi</div></a>
      <div class="a-icon-row"><a aria-label="5 yıldız üzerinden 4,0, 1.072 puan" href="/product-reviews/B0GCZGMSDT/ref=zg"><span class="a-size-small">1.072</span></a></div>
    </div></div>
  </div></div>
  <div id="gridItemRoot"><div data-asin="B0FP4XN8MN">
    <span class="zg-bdg-text">#2</span>
    <div class="zg-grid-general-faceout"><div id="B0FP4XN8MN" class="p13n-sc-uncoverable-faceout">
      <img alt="Stanley" src="https://images-eu.ssl-images-amazon.com/images/I/61Xj0MSKfSL._AC_UL300_SR300,200_.jpg">
      <div class="_cDEzb_p13n-sc-css-line-clamp-3_g3dy1">Stanley IceFlow Pipetli Termos Bardak 0.89 L</div>
    </div></div>
  </div></div>
</div>
<div id="zg-left-col">
  <a href="/gp/bestsellers/kitchen/ref=zg_bs_nav_kitchen_0">Mutfak</a>
  <a href="/gp/bestsellers/kitchen/13511256031/ref=zg_bs_nav_kitchen_1">Çay ve Kahve</a>
  <a href="/gp/bestsellers/kitchen/13511257031/ref=zg_bs_nav_kitchen_1">Küçük Mutfak Aletleri</a>
  <a href="/gp/movers-and-shakers/kitchen/">Yükselenler</a>
</div>`;

// Kök sayfa: kategori başına karusel.
const ROOT = `
<div id="p13n-zg-list-carousel-1"><h2>Mutfak Kategorisinde Çok Satanlar</h2>
  <div data-a-carousel-options="${esc({ ajax: { id_list: [
    JSON.stringify({ id: "B0083CUYW6", metadataMap: { "render.zg.rank": "1" } }),
    JSON.stringify({ id: "B0CFMSCVDK", metadataMap: { "render.zg.rank": "2" } }),
  ] } })}"></div>
</div>
<div id="zg-left-col">
  <a href="/gp/bestsellers/ref=zg_bs_unv">Çok Satanlar</a>
  <a href="/gp/bestsellers/kitchen/ref=zg_bs_nav_0">Mutfak</a>
  <a href="/gp/bestsellers/electronics/ref=zg_bs_nav_0">Elektronik</a>
</div>`;

describe("trend ayrıştırıcı", () => {
  it("kategori grid'i: tam sıra listesi + DOM başlık/görsel/değerlendirme + yükseliş yüzdesi", () => {
    const r = parseTrendPage(GRID, "bestsellers", "kitchen");
    expect(r.items.map((i) => [i.rank, i.asin])).toEqual([[1, "B0GCZGMSDT"], [2, "B0FP4XN8MN"], [3, "B0DXFDZ8QY"]]);
    const [a, b, c] = r.items;
    expect(a.title).toBe("Philips 5500 Serisi LatteGo Tam Otomatik Espresso Makinesi");
    expect(a.image).toBe("https://images-eu.ssl-images-amazon.com/images/I/51wb2FzLg5L._AC_UL400_.jpg");
    expect(a.ratings).toBe(1072);
    expect(b.pctChange).toBe(1234);
    expect(c.title).toBeNull(); // DOM'da olmayan (sonradan yüklenen) ürün yine listede
    expect(r.empty).toBe(false);
  });

  it("alt kategoriler sol menüden; açılan kategorinin kendisi ve başka liste linkleri alınmaz", () => {
    const r = parseTrendPage(GRID, "bestsellers", "kitchen");
    expect(r.departments).toEqual([
      { slug: "kitchen/13511256031", name: "Çay ve Kahve" },
      { slug: "kitchen/13511257031", name: "Küçük Mutfak Aletleri" },
    ]);
  });

  it("kök sayfa: karusel kimlikleri + kategori başlığı; departmanlar ('ref' kök linki hariç)", () => {
    const r = parseTrendPage(ROOT, "bestsellers");
    expect(r.items.map((i) => [i.asin, i.rank, i.section])).toEqual([
      ["B0083CUYW6", 1, "Mutfak Kategorisinde Çok Satanlar"],
      ["B0CFMSCVDK", 2, "Mutfak Kategorisinde Çok Satanlar"],
    ]);
    expect(r.departments.map((d) => d.slug)).toEqual(["electronics", "kitchen"]);
  });

  it("boş Yükselenler sayfası → empty", () => {
    const r = parseTrendPage(`<div id="zg-left-col">Üzgünüz, bu kategoride en iyi performans gösteren ürün yok.</div>`, "movers-and-shakers", "kitchen");
    expect(r.empty).toBe(true);
    expect(r.items).toEqual([]);
  });
});

describe("trend yardımcıları", () => {
  it("kategori anahtarı ve yol güvenli", () => {
    expect(normalizeTrendCategory("Kitchen")).toBe("kitchen");
    expect(normalizeTrendCategory("kitchen/13511256031/")).toBe("kitchen/13511256031");
    expect(normalizeTrendCategory("../../admin")).toBe("");
    expect(normalizeTrendCategory("kitchen?x=1")).toBe("");
    expect(trendPath("movers-and-shakers", "")).toBe("/gp/movers-and-shakers/");
    expect(trendPath("new-releases", "kitchen/13511256031")).toBe("/gp/new-releases/kitchen/13511256031/");
    expect(isTrendList("bestsellers")).toBe(true);
    expect(isTrendList("most-gifted")).toBe(false);
  });

  it("öne çıkan kelimeler: en az 2 üründe geçen, ikili kelime teki gölgeler, renk/ölçü/model kodu atılır", () => {
    const k = trendKeywords([
      "Stanley IceFlow Pipetli Termos Bardak 0.89 L Siyah",
      "Stanley Quencher Termos Bardak 1.18 L Beyaz",
      "Philips Espresso Makinesi EP5547/90",
      "Philips Kahve Makinesi HD7461",
      "Termos Bardak Paslanmaz Çelik",
    ], "tr");
    const terms = k.map((x) => x.term);
    expect(terms[0]).toBe("termos bardak");
    expect(k[0].count).toBe(3);
    expect(terms).toContain("stanley");
    expect(terms).toContain("philips");
    expect(terms).not.toContain("termos"); // "termos bardak" aynı sıklıkta → tek kelime gizli
    expect(terms).not.toContain("siyah");
    expect(terms.some((t) => /ep5547|hd7461/.test(t))).toBe(false);
  });

  it("listeye yeni girenler: önceki görüntü yoksa boş", () => {
    expect([...newEntries(["A", "B", "C"], ["A", "X"])]).toEqual(["B", "C"]);
    expect(newEntries(["A"], null).size).toBe(0);
  });
});
