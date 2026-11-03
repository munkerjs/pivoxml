// Trend Ürün Keşfi — Amazon liste sayfası ayrıştırıcısı (yalnız sunucu; cheerio). Saf tipler/sabitler trends.ts'te.
// Kategori sayfası grid'dir (`data-client-recs-list` = tüm sıra + ASIN + yükseliş %; DOM'da ilk ~30 ürünün başlık/görseli),
// kök sayfa kategori başına karuseldir (`data-a-carousel-options` id_list). Departmanlar sol menüdeki /gp/<liste>/<slug>/
// linklerinden, alt kategoriler /gp/<liste>/<slug>/<düğüm>/ linklerinden okunur.
import * as cheerio from "cheerio";
import type { TrendDepartment, TrendItem, TrendList, TrendParse } from "./trends";

const num = (s: string | undefined | null): number | null => {
  const d = (s ?? "").replace(/[^\d]/g, "");
  return d ? Number(d) : null;
};
/** "1,234%" / "1.234 %" / "+56%" → 1234 / 56. */
const pct = (s: string | undefined | null): number | null => {
  const m = (s ?? "").replace(/[.,\s](?=\d{3}\b)/g, "").match(/-?\d+(?:[.,]\d+)?/);
  return m ? Math.round(Number(m[0].replace(",", "."))) : null;
};
/** Görsel adresini makul boyuta çevir (._AC_UL300_SR300,200_ → ._AC_UL400_). */
const bigImage = (src: string | undefined): string | null => {
  if (!src || !/^https:\/\//.test(src)) return null;
  return src.replace(/\._[^/]*_\.(jpe?g|png|webp)$/i, "._AC_UL400_.$1");
};

/** current: açılan kategori (kendine giden menü linki alt kategori sayılmaz). */
export function parseTrendPage(html: string, list: TrendList, current = ""): TrendParse {
  const $ = cheerio.load(html);
  const byAsin = new Map<string, TrendItem>();
  const add = (asin: string, rank: number, extra: Partial<TrendItem> = {}) => {
    if (!/^[A-Z0-9]{10}$/.test(asin)) return;
    const cur = byAsin.get(asin);
    if (cur) { for (const [k, v] of Object.entries(extra)) if (v != null && (cur as unknown as Record<string, unknown>)[k] == null) (cur as unknown as Record<string, unknown>)[k] = v; return; }
    byAsin.set(asin, { asin, rank, title: null, image: null, ratings: null, pctChange: null, section: null, ...extra });
  };

  // 1) Kategori grid'i: tam sıra listesi (50) + yükseliş yüzdesi.
  $("[data-client-recs-list]").each((_, el) => {
    try {
      const arr = JSON.parse($(el).attr("data-client-recs-list") ?? "[]") as { id?: string; metadataMap?: Record<string, string> }[];
      for (const r of arr) {
        const md = r.metadataMap ?? {};
        add(String(r.id ?? ""), num(md["render.zg.rank"]) ?? byAsin.size + 1, { pctChange: pct(md["render.zg.bsms.percentageChange"]) });
      }
    } catch { /* bozuk JSON: DOM'dan okunur */ }
  });

  // 2) Kök sayfa: kategori başına karusel (id_list öğeleri JSON string).
  $("[data-a-carousel-options]").each((_, el) => {
    let opts: { ajax?: { id_list?: string[] } };
    try { opts = JSON.parse($(el).attr("data-a-carousel-options") ?? "{}"); } catch { return; }
    const ids = opts.ajax?.id_list ?? [];
    if (!ids.length) return;
    const section = $(el).closest("[id^='p13n-zg']").find("h2").first().text().trim()
      || $(el).parent().closest("div").find("h2").first().text().trim() || null;
    ids.forEach((raw, i) => {
      try {
        const r = JSON.parse(raw) as { id?: string; metadataMap?: Record<string, string> };
        add(String(r.id ?? ""), num(r.metadataMap?.["render.zg.rank"]) ?? i + 1, { section: section?.replace(/\s+/g, " ") ?? null });
      } catch { /* atla */ }
    });
  });

  // 3) DOM kartları: başlık, görsel, değerlendirme sayısı, (varsa) rozet sırası ve yüzde.
  $(".p13n-sc-uncoverable-faceout[id], [data-asin] .zg-grid-general-faceout").each((_, el) => {
    const card = $(el);
    const asin = (card.attr("id") || card.closest("[data-asin]").attr("data-asin") || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(asin)) return;
    const root = card.closest("#gridItemRoot, .a-carousel-card, li").length ? card.closest("#gridItemRoot, .a-carousel-card, li") : card;
    const img = root.find("img").first();
    const title = (root.find("[class*='line-clamp']").first().text() || img.attr("alt") || "").replace(/\s+/g, " ").trim() || null;
    const rankTxt = root.find(".zg-bdg-text").first().text();
    const ratingLabel = root.find("a[aria-label]").filter((_, a) => /\d/.test($(a).attr("aria-label") ?? "") && /product-reviews|customerReviews/.test($(a).attr("href") ?? "")).first().attr("aria-label");
    const ratings = ratingLabel ? num(ratingLabel.split(/[,،]\s*(?=[\d.]+\s*\D*$)/).pop()) : num(root.find(".a-icon-row .a-size-small").first().text());
    const pctTxt = root.find(".zg-percent-change, [class*='percent-change']").first().text();
    add(asin, num(rankTxt) ?? byAsin.size + 1, {
      title, image: bigImage(img.attr("src")), ratings, pctChange: pct(pctTxt),
    });
  });

  const items = [...byAsin.values()].sort((a, b) => (a.section ?? "").localeCompare(b.section ?? "") || a.rank - b.rank);
  // Departmanlar (kök sayfada) + alt kategoriler (kategori sayfasında): aynı listenin sol menü linkleri.
  const departments: TrendDepartment[] = [];
  const seen = new Set<string>();
  const re = new RegExp(`^(?:https?://[^/]+)?/gp/${list}/([a-z0-9-]+)(?:/(\\d{3,20}))?/?$`, "i");
  $("a[href]").each((_, a) => {
    const href = ($(a).attr("href") ?? "").split("/ref=")[0].split("?")[0];
    const m = href.match(re);
    const name = $(a).text().replace(/\s+/g, " ").trim();
    if (!m || !name || name.length > 60 || m[1].toLowerCase() === "ref") return;
    const slug = m[2] ? `${m[1].toLowerCase()}/${m[2]}` : m[1].toLowerCase();
    if (seen.has(slug) || (current && slug === current)) return;
    seen.add(slug); departments.push({ slug, name });
  });
  const empty = items.length === 0;
  return { items, departments: departments.sort((x, y) => x.name.localeCompare(y.name, "tr")), empty };
}
