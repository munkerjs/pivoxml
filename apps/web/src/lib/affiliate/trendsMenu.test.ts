import { describe, expect, it } from "vitest";
import { cleanTrendDepartments, parseTrendPage, trendMenuLink } from "./trendsParse";

// amazon.com Çok Satanlar (2026-11): menü `/Best-Sellers-<Ad>/zgbs/<slug>[/<düğüm>]`, bölüm başlıklarında "See More" linkleri.
const ROOT_COM = `
<div class="_p13n-zg-nav-tree-all_style_zg-browse-group__x">
  <ul>
    <li class="_p13n-zg-nav-tree-all_style_zg-browse-item__1rdKf"><span class="a-list-item"><a href="/Best-Sellers-Appliances/zgbs/appliances/ref=zg_bs_nav_appliances_0">Appliances</a></span></li>
    <li class="_p13n-zg-nav-tree-all_style_zg-browse-item__1rdKf"><span class="a-list-item"><a href="/Best-Sellers-Beauty-Personal-Care/zgbs/beauty/ref=zg_bs_nav_beauty_0">Beauty &amp; Personal Care</a></span></li>
  </ul>
</div>
<div id="p13n-zg-beauty"><h2>Best Sellers in Beauty</h2><a href="/gp/bestsellers/beauty/ref=zg_bs_beauty_sm">See More</a></div>
<div id="p13n-zg-kitchen"><h2>Best Sellers in Kitchen</h2><a href="/gp/bestsellers/kitchen/ref=zg_bs_kitchen_sm">See More</a></div>`;

describe("trendMenuLink", () => {
  it("eski /gp/ ve yeni zgbs biçimini okur", () => {
    expect(trendMenuLink("/gp/bestsellers/garden/ref=zg_bs_nav_garden_0", "bestsellers")).toBe("garden");
    expect(trendMenuLink("/Best-Sellers-Kitchen-Dining-Bakeware/zgbs/kitchen/289668/ref=zg_bs_nav_kitchen_1", "bestsellers")).toBe("kitchen/289668");
    expect(trendMenuLink("https://www.amazon.com/Best-Sellers-Appliances/zgbs/appliances?x=1", "bestsellers")).toBe("appliances");
    expect(trendMenuLink("/gp/new-releases/appliances/ref=zg_bsnr_nav_appliances_0", "new-releases")).toBe("appliances");
  });
  it("başka listenin ya da ürünün linkini almaz", () => {
    expect(trendMenuLink("/Best-Sellers-Appliances/zgbs/appliances", "new-releases")).toBeNull();
    expect(trendMenuLink("/dp/B000000000", "bestsellers")).toBeNull();
    expect(trendMenuLink("/Best-Sellers/zgbs/ref=zg_bsms_tab_bs", "bestsellers")).toBeNull();
  });
});

describe("parseTrendPage departmanları", () => {
  it("menü ağacını okur, \"See More\" linklerini departman saymaz", () => {
    const r = parseTrendPage(ROOT_COM, "bestsellers", "", "amazon.com");
    expect(r.departments).toEqual([
      { slug: "appliances", name: "Appliances" },
      { slug: "beauty", name: "Beauty & Personal Care" },
    ]);
  });
  it("menü ağacı yoksa tüm linklerden okur ama \"daha fazla\" adlıları atar", () => {
    const html = `<a href="/gp/bestsellers/garden/ref=zg_bs_nav_garden_0">Bahçe</a><a href="/gp/bestsellers/home/ref=zg_bs_home_sm">Daha fazla göster</a>`;
    expect(parseTrendPage(html, "bestsellers", "", "amazon.com.tr").departments).toEqual([{ slug: "garden", name: "Bahçe" }]);
  });
});

describe("cleanTrendDepartments", () => {
  it("eski önbellekteki See More kayıtlarını atar ve yeniden çekim ister", () => {
    expect(cleanTrendDepartments([{ slug: "kitchen", name: "See More" }, { slug: "beauty", name: "Beauty" }]))
      .toEqual({ departments: [{ slug: "beauty", name: "Beauty" }], dirty: true });
    expect(cleanTrendDepartments([{ slug: "beauty", name: "Beauty" }]).dirty).toBe(false);
  });
});
