// Ayna satırlarından platform feed'i üretimi (saf): Google Merchant / Meta (RSS 2.0 + g:) ve Akakçe XML.
// Her feed'in kendi filtreleri + kuralları + ayarları uygulanır. Kimlik (g:id = SKU, yoksa Woo id) eklentideki
// VST_Merchant ile aynıdır → Merchant geçmişi bozulmaz.
import { clamp, money, xmlText } from "./xml";
import type { Enrichment, SiteFeedConfig, SiteProductRow } from "./types";
import { validGtin } from "./mapWoo";
import { guardFeedItem } from "../merchantPolicy";
import type { Snapshot } from "./changes";
import {
  filterReason, fillTemplate, matches, roundPrice,
  type EvalItem, type FeedFilters, type FeedPlatform, type FeedRule, type FeedSettings,
} from "./platform";

const MAX_TITLE = 150, MAX_EXTRA_IMAGES = 10;
export type SkipReason = "not_published" | "not_purchasable" | "hidden" | "no_price";
/** Sitedeki ham ürün verisi (KDV dahil sayısal fiyatlar). Feed ayarları/kuralları bunun üzerine uygulanır. */
export interface Payload {
  id: string; wooId: number; name: string; description: string; shortDescription: string; link: string; image: string; gallery: string[];
  availability: string; regular: number; sale: number | null; brand: string; cardBrand: string; gtin: string; mpn: string; condition: string;
  itemGroupId: string; productType: string[]; category: string; quantity: number | null; deliveryDays: number | null;
  type: "simple" | "variation"; orderStep: number | null; weight: number | null;
  /** pivoxml kartında "Ücretsiz Kargo" açık → feedde kargo 0 (kural ezebilir). */
  freeShipping?: boolean;
  /** Stok 0'da sitede fiyat yerine "Fiyat Sorunuz" (eklenti) → sayfada fiyat yok. */
  askPrice?: boolean;
}

const taxed = (amount: number, row: SiteProductRow, parent: SiteProductRow | null, cfg: SiteFeedConfig) => {
  if (cfg.pricesTaxInclusive) return amount;
  const cls = row.taxClass === "parent" ? parent?.taxClass ?? "" : row.taxClass;
  const rate = cfg.taxRates[cls] ?? cfg.taxRates[""] ?? 0;
  return amount * (1 + rate / 100);
};

/** Tek ürün/varyasyonun ham verisi; feed'e hiç giremiyorsa (yayında değil vb.) atlama nedeni. */
export function payloadOf(row: SiteProductRow, parent: SiteProductRow | null, cfg: SiteFeedConfig, enrich?: Enrichment): Payload | SkipReason {
  if (row.status !== "publish" && (parent?.status ?? row.status) !== "publish") return "not_published";
  if (!row.purchasable) return "not_purchasable";
  if (!(parent ?? row).visible) return "hidden";
  const name = parent ? `${parent.name}${row.variantSuffix ? ` - ${row.variantSuffix}` : ""}` : row.name;
  const base = row.regularPrice ?? row.salePrice;
  if (base == null) return "no_price";
  const image = row.image || parent?.image || "";
  const gallery = (parent ?? row).gallery.filter((g) => g && g !== image).slice(0, MAX_EXTRA_IMAGES);
  const regular = taxed(base, row, parent, cfg);
  const sale = row.onSale && row.salePrice != null && row.salePrice < base ? taxed(row.salePrice, row, parent, cfg) : null;
  const availability = row.preorder ? "preorder" : row.stockStatus === "onbackorder" ? "backorder" : row.stockStatus === "instock" ? "in_stock" : "out_of_stock";
  const e = enrich?.get(row.wooId) ?? (parent ? enrich?.get(parent.wooId) : undefined);
  // GTIN varyasyona özeldir (parent'tan miras alınmaz → "duplicate GTIN" reddi olmasın).
  const gtin = row.gtin || validGtin(enrich?.get(row.wooId)?.gtin) || "";
  return {
    id: row.sku || String(row.wooId), wooId: row.wooId, name,
    description: row.description || parent?.description || "", shortDescription: row.shortDescription || parent?.shortDescription || "",
    link: row.link || parent?.link || "", image, gallery, availability, regular, sale,
    brand: (parent ?? row).brand || row.brand || e?.brand || "", cardBrand: e?.brand ?? "", gtin, mpn: row.mpn || parent?.mpn || "",
    condition: ["new", "refurbished", "used"].includes(row.condition ?? "") ? row.condition! : "new",
    itemGroupId: parent ? String(parent.wooId) : "", productType: (parent ?? row).categoryPaths.slice(0, 5),
    category: (parent ?? row).firstCategory || "", quantity: row.stockQuantity, deliveryDays: row.deliveryDays,
    type: parent ? "variation" : "simple", orderStep: e?.orderStep ?? null, weight: e?.weight ?? null,
    freeShipping: !!e?.freeShipping, askPrice: !!e?.askPrice,
  };
}

/** Feed'e yazılacak son hâl (ayarlar + kurallar uygulanmış). */
export interface FeedItem {
  id: string; title: string; description: string; link: string; image: string; gallery: string[];
  availability: string; price: number; salePrice: number | null; brand: string; gtin: string; mpn: string; condition: string;
  itemGroupId: string; productType: string[]; category: string; googleCategory: string; quantity: number; deliveryDays: number;
  shippingCost: number | null; customLabels: string[];
  /** Satış adedi (min/adet katı) > 1 → fiyat paket toplamıdır (Google g:multipack). */
  multipack?: number;
}
export interface PlatformFeedSpec { platform: FeedPlatform; settings: FeedSettings; filters: FeedFilters; rules: FeedRule[] }

const withQuery = (url: string, q: string) => (!q || !url ? url : url + (url.includes("?") ? "&" : "?") + q);
function evalItemOf(p: Payload, it: FeedItem, isManaged: boolean): EvalItem {
  return {
    title: it.title, sku: p.id === String(p.wooId) ? "" : p.id, gtin: it.gtin, mpn: it.mpn, brand: it.brand, categories: it.productType,
    price: it.salePrice ?? it.price, regularPrice: it.price, stock: it.quantity, stockKnown: p.quantity != null, availability: it.availability,
    onSale: it.salePrice != null, imageCount: (it.image ? 1 : 0) + it.gallery.length, description: it.description, type: p.type,
    source: isManaged ? "pivoxml" : "site", deliveryDays: it.deliveryDays, wooId: p.wooId, orderStep: p.orderStep, weight: p.weight,
  };
}
/** Kural eylemi uygular; "skip" ise false döner. */
function applyRule(it: FeedItem, r: FeedRule, ev: EvalItem, baseName: string): boolean {
  const v = r.action.value ?? "";
  const n = Number(String(v).replace(",", "."));
  switch (r.action.type) {
    case "skip": return false;
    case "prefix_title": it.title = `${fillTemplate(v, ev, baseName)} ${it.title}`.trim(); break;
    case "suffix_title": it.title = `${it.title} ${fillTemplate(v, ev, baseName)}`.trim(); break;
    case "replace_title": { const [from, to = ""] = v.split("=>"); if (from) it.title = it.title.split(from).join(to).replace(/\s+/g, " ").trim(); break; }
    case "price_percent": if (Number.isFinite(n)) { it.price *= 1 + n / 100; if (it.salePrice != null) it.salePrice *= 1 + n / 100; } break;
    case "price_amount": if (Number.isFinite(n)) { it.price = Math.max(0, it.price + n); if (it.salePrice != null) it.salePrice = Math.max(0, it.salePrice + n); } break;
    case "price_times_step": { const k = Math.max(1, ev.orderStep ?? 1); it.price *= k; if (it.salePrice != null) it.salePrice *= k; if (k > 1) it.multipack = k; break; }
    case "set_stock": if (Number.isFinite(n)) { it.quantity = Math.max(0, Math.floor(n)); } break;
    case "cap_stock": if (Number.isFinite(n)) { it.quantity = Math.min(it.quantity, Math.max(0, Math.floor(n))); } break;
    case "set_field": {
      const val = fillTemplate(v, ev, baseName);
      switch (r.action.target) {
        case "title": it.title = val; break; case "description": it.description = val; break; case "brand": it.brand = val; break;
        case "gtin": it.gtin = validGtin(val) ?? ""; break; case "mpn": it.mpn = val; break;
        case "condition": if (["new", "refurbished", "used"].includes(val)) it.condition = val; break;
        case "availability": if (["in_stock", "out_of_stock", "backorder", "preorder"].includes(val)) it.availability = val; break;
        case "google_category": it.googleCategory = val; break; case "product_type": it.productType = val ? [val] : []; break;
        case "category": it.category = val; break;
        case "delivery_days": if (Number.isFinite(Number(val))) it.deliveryDays = Math.max(0, Math.floor(Number(val))); break;
        case "shipping_cost": if (val === "") it.shippingCost = null; else if (Number.isFinite(Number(val.replace(",", ".")))) it.shippingCost = Math.max(0, Number(val.replace(",", "."))); break;
        default: { const m = /^custom_label_([0-4])$/.exec(r.action.target ?? ""); if (m) it.customLabels[Number(m[1])] = val; }
      }
      break;
    }
  }
  return true;
}

export interface Decision { wooId: number; id: string; title: string; price: number; quantity: number; brand: string; included: boolean; reason?: string }
/** Tek ürün için feed kararı: ya FeedItem ya da atlama nedeni (önizleme ve üretim aynı yolu kullanır). */
export function decide(p: Payload, spec: PlatformFeedSpec, cfg: SiteFeedConfig, managed: Set<number>): FeedItem | string {
  const s = spec.settings;
  const regular = p.regular, sale = p.sale;
  const qty = p.quantity != null ? Math.max(0, p.quantity) : p.availability === "in_stock" ? (s.unknownStockQty ?? 10) : 0;
  const it: FeedItem = {
    id: p.id, title: p.name, description: s.descriptionSource === "short" ? (p.shortDescription || p.description) : (p.description || p.shortDescription),
    link: withQuery(p.link, s.linkQuery ?? ""), image: p.image, gallery: p.gallery, availability: p.availability,
    price: regular, salePrice: sale, brand: p.brand, gtin: p.gtin, mpn: p.mpn, condition: p.condition, itemGroupId: p.itemGroupId,
    productType: p.productType, category: p.category || "Genel", googleCategory: s.googleCategory ?? "", quantity: qty,
    deliveryDays: p.deliveryDays ?? s.defaultDeliveryDays ?? 0, shippingCost: p.freeShipping ? 0 : null, customLabels: ["", "", "", "", ""],
  };
  const ev = evalItemOf(p, it, managed.has(p.wooId));
  const why = filterReason(ev, spec.filters);
  if (why) return why;
  if (s.titleTemplate) it.title = fillTemplate(s.titleTemplate, ev, p.name) || p.name;
  // Google/Meta: feed fiyatı AÇILIŞ SAYFASIYLA AYNI olmalı (Merchant landing page + yanlış beyan) → feed'e özel fiyat
  // oynamaları (yüzde/tutar/yuvarlama) bu platformlarda UYGULANMAZ. Stokta olmayan ürün kuralla "stokta" yapılamaz.
  const strict = spec.platform === "google" || spec.platform === "meta";
  // Google Merchant (yanlış beyan + muadil ürün kuralı) — KURALLARDAN ÖNCE: sitedeki OEM/geçersiz marka yerine kartın
  // üretici markası; OEM ile başlayan muadil başlık düzeltilir (başlık yalnız Google/Meta). Kullanıcı kuralı markayı
  // bilerek değiştirirse kural kazanır.
  const g = guardFeedItem({ title: it.title, siteBrand: it.brand, cardBrand: p.cardBrand });
  it.brand = g.brand;
  if (strict) it.title = g.title;
  // Stokta olmayan "Fiyat Sorunuz" ürünü: sayfada fiyat görünmez → feeddeki fiyatla çelişir (Merchant landing page).
  if (strict && p.askPrice && p.availability === "out_of_stock") return "ask_price";
  const adj = strict ? 0 : s.priceAdjustPercent ?? 0;
  if (adj) { it.price *= 1 + adj / 100; if (it.salePrice != null) it.salePrice *= 1 + adj / 100; }
  const origAvailability = it.availability;
  for (const r of spec.rules) {
    if (!r.enabled) continue;
    if (strict && (r.action.type === "price_percent" || r.action.type === "price_amount")) continue;
    const cur = evalItemOf(p, it, managed.has(p.wooId));
    if (!matches(cur, r.conditions, r.logic)) continue;
    if (!applyRule(it, r, cur, p.name)) return "rule_skip";
  }
  if (origAvailability === "out_of_stock" && it.availability !== "out_of_stock") it.availability = "out_of_stock";
  // Google toplu satış kuralı: sitede yalnız N'li (adet katı) satılan üründe feed fiyatı = N × birim fiyat + g:multipack N
  // (sayfa birim fiyat + min adet gösterir). Kural zaten uyguladıysa tekrar çarpılmaz.
  const step = Math.max(1, Math.floor(p.orderStep ?? 1));
  if (spec.platform === "google" && s.autoMultipack && step > 1 && !it.multipack) {
    it.price *= step; if (it.salePrice != null) it.salePrice *= step; it.multipack = step;
  }
  // Kural marka yazmadıysa (boş) yalnız ayarda bilerek verilen yedek marka; mağaza adı OTOMATİK marka değil.
  if (!it.brand) it.brand = s.brandFallback || "";
  if ((spec.platform === "google" || spec.platform === "meta") && !it.image) return "no_image"; // platform şartı
  it.title = clamp(it.title, spec.platform === "akakce" ? 200 : MAX_TITLE);
  it.description = clamp(it.description || it.title, 5000);
  const rounding = strict ? undefined : s.priceRounding;
  it.price = roundPrice(it.price, rounding);
  if (it.salePrice != null) { it.salePrice = roundPrice(it.salePrice, rounding); if (it.salePrice >= it.price) it.salePrice = null; }
  return it;
}

function shippingOf(it: FeedItem, s: FeedSettings, cfg: SiteFeedConfig): number | null {
  if (it.shippingCost != null) return it.shippingCost;
  const freeMin = s.shippingFreeMin ?? cfg.siteFreeShippingMin;
  const flat = s.shippingCost ?? cfg.siteShippingCost ?? null;
  if (flat == null && !freeMin) return null;
  return freeMin > 0 && (it.salePrice ?? it.price) >= freeMin ? 0 : flat ?? 0;
}
const tag = (name: string, v: string) => (v === "" ? "" : `\t\t<${name}>${xmlText(v)}</${name}>\n`);
export function googleItem(d: FeedItem, s: FeedSettings, cfg: SiteFeedConfig): string {
  let x = "\t<item>\n" + tag("g:id", d.id) + tag("g:title", d.title) + tag("g:description", d.description) + tag("g:link", d.link) + tag("g:image_link", d.image);
  for (const g of d.gallery) x += tag("g:additional_image_link", g);
  x += tag("g:availability", d.availability) + tag("g:price", `${money(d.price)} ${cfg.currency}`);
  if (d.salePrice != null) x += tag("g:sale_price", `${money(d.salePrice)} ${cfg.currency}`);
  x += tag("g:condition", d.condition) + tag("g:brand", d.brand) + tag("g:gtin", d.gtin) + tag("g:mpn", d.mpn);
  if (d.multipack && d.multipack > 1) x += tag("g:multipack", String(d.multipack));
  if (!d.gtin && (!d.mpn || !d.brand)) x += tag("g:identifier_exists", "no");
  x += tag("g:item_group_id", d.itemGroupId);
  for (const p of d.productType) x += tag("g:product_type", p);
  x += tag("g:google_product_category", d.googleCategory);
  const ship = shippingOf(d, s, cfg);
  if (ship != null) x += `\t\t<g:shipping>\n\t\t\t<g:country>TR</g:country>\n\t\t\t<g:price>${money(ship)} ${xmlText(cfg.currency)}</g:price>\n\t\t</g:shipping>\n`;
  d.customLabels.forEach((l, i) => { x += tag(`g:custom_label_${i}`, l); });
  return x + "\t</item>\n";
}
export function akakceItem(d: FeedItem, s: FeedSettings, cfg: SiteFeedConfig): string {
  const ship = shippingOf(d, s, cfg) ?? 0;
  const desc = d.description.replace(/]]>/g, "]]]]><![CDATA[>");
  return "\t<product>\n"
    + `\t\t<sku>${xmlText(d.id)}</sku>\n\t\t<name>${xmlText(d.title)}</name>\n\t\t<url>${xmlText(d.link)}</url>\n\t\t<imgUrl>${xmlText(d.image)}</imgUrl>\n`
    + `\t\t<description><![CDATA[${desc}]]></description>\n\t\t<price>${money(d.salePrice ?? d.price)}</price>\n\t\t<shipPrice>${money(ship)}</shipPrice>\n`
    + `\t\t<dayOfDelivery>${d.deliveryDays}</dayOfDelivery>\n\t\t<expressDeliveryTime>12</expressDeliveryTime>\n\t\t<quantity>${d.availability === "out_of_stock" ? 0 : d.quantity}</quantity>\n`
    + `\t\t<productBrand>${xmlText(d.brand)}</productBrand>\n\t\t<productCategory>${xmlText(d.category)}</productCategory>\n\t</product>\n`;
}

export interface FeedBuild {
  xml: string; items: number; skipped: Record<string, number>; decisions?: Decision[];
  /** Değişiklik günlüğü için: feed'e girenlerin özeti + girmeyenlerin nedeni (feed kimliğine göre). */
  snapshot: Snapshot; skipReasons: Record<string, string>;
}
/** Ayna satırlarından tek platform feed'i. Varyasyonlu ana ürün kendisi çıkmaz; varyasyonları ayrı item olur.
 *  explain=true → her ürün için karar (önizleme). */
export function buildPlatformFeed(rows: SiteProductRow[], cfg: SiteFeedConfig, spec: PlatformFeedSpec, enrich?: Enrichment, explain = false): FeedBuild {
  const parents = new Map(rows.filter((r) => r.kind === "variable").map((r) => [r.wooId, r]));
  const managed = new Set(enrich ? [...enrich.keys()] : []);
  const out: string[] = [], skipped: Record<string, number> = {}, decisions: Decision[] = [];
  const snapshot: Snapshot = { v: 1, items: {} }, skipReasons: Record<string, string> = {};
  const max = spec.settings.maxItems ?? Infinity;
  let items = 0;
  for (const r of rows) {
    if (r.kind === "variable") continue;
    const parent = r.kind === "variation" ? parents.get(r.parentId ?? -1) ?? null : null;
    if (r.kind === "variation" && !parent) continue; // üst ürün sitede yok/yayında değil
    const p = payloadOf(r, parent, cfg, enrich);
    let d: FeedItem | string = typeof p === "string" ? p : decide(p, spec, cfg, managed);
    if (typeof d !== "string" && items >= max) d = "max_items";
    if (typeof d === "string") {
      skipped[d] = (skipped[d] ?? 0) + 1;
      skipReasons[r.sku || String(r.wooId)] = d;
      if (explain) decisions.push({ wooId: r.wooId, id: r.sku || String(r.wooId), title: parent ? `${parent.name} - ${r.variantSuffix ?? ""}` : r.name, price: r.salePrice ?? r.regularPrice ?? 0, quantity: r.stockQuantity ?? 0, brand: (parent ?? r).brand ?? "", included: false, reason: d });
      continue;
    }
    out.push(spec.platform === "akakce" ? akakceItem(d, spec.settings, cfg) : googleItem(d, spec.settings, cfg));
    items++;
    snapshot.items[d.id] = [r.wooId, d.title, Math.round((d.salePrice ?? d.price) * 100) / 100, d.availability === "out_of_stock" ? 0 : d.quantity, d.availability];
    if (explain) decisions.push({ wooId: r.wooId, id: d.id, title: d.title, price: d.salePrice ?? d.price, quantity: d.quantity, brand: d.brand, included: true });
  }
  const xml = spec.platform === "akakce"
    ? `<?xml version="1.0" encoding="UTF-8"?>\n<products>\n` + out.join("") + "</products>\n"
    : `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n\t<title>${xmlText(cfg.siteName)}</title>\n\t<link>${xmlText(cfg.siteUrl)}</link>\n\t<description>${xmlText(cfg.siteName)}</description>\n` + out.join("") + "</channel>\n</rss>\n";
  return { xml, items, skipped, snapshot, skipReasons, ...(explain ? { decisions } : {}) };
}

/** Filtrelerden geçen ürünler (kurallar uygulanmadan) — kural sayaçları ve "uyan/uymayan" listesi için. */
function* eligibleItems(rows: SiteProductRow[], cfg: SiteFeedConfig, spec: PlatformFeedSpec, enrich?: Enrichment): Generator<{ p: Payload; base: FeedItem; ev: EvalItem }> {
  const parents = new Map(rows.filter((r) => r.kind === "variable").map((r) => [r.wooId, r]));
  const managed = new Set(enrich ? [...enrich.keys()] : []);
  for (const r of rows) {
    if (r.kind === "variable") continue;
    const parent = r.kind === "variation" ? parents.get(r.parentId ?? -1) ?? null : null;
    if (r.kind === "variation" && !parent) continue;
    const p = payloadOf(r, parent, cfg, enrich);
    if (typeof p === "string") continue;
    const base = decide(p, { ...spec, rules: [] }, cfg, managed);
    if (typeof base === "string") continue; // filtrelerde elendi
    yield { p, base, ev: evalItemOf(p, base, managed.has(p.wooId)) };
  }
}
/** Kural başına sayım: filtrelerden geçen ürünlerin kaçı kuralın koşuluna uyuyor (her kural bağımsız sayılır,
 *  önceki kuralın etkisi hesaba katılmaz). */
export function ruleStats(rows: SiteProductRow[], cfg: SiteFeedConfig, spec: PlatformFeedSpec, enrich?: Enrichment): { eligible: number; rules: { id: string; matched: number }[] } {
  const counts = new Map(spec.rules.map((r) => [r.id, 0]));
  let eligible = 0;
  for (const { ev } of eligibleItems(rows, cfg, spec, enrich)) {
    eligible++;
    for (const rule of spec.rules) if (matches(ev, rule.conditions, rule.logic)) counts.set(rule.id, (counts.get(rule.id) ?? 0) + 1);
  }
  return { eligible, rules: spec.rules.map((r) => ({ id: r.id, matched: counts.get(r.id) ?? 0 })) };
}
export interface RuleMatchItem { wooId: number; id: string; title: string; price: number; quantity: number; brand: string; orderStep: number | null; weight: number | null; link: string; source: "pivoxml" | "site" }
/** Bir kurala uyan (matched=true) ya da uymayan ürünler (filtrelerden geçenler içinde). */
export function ruleMatchList(rows: SiteProductRow[], cfg: SiteFeedConfig, spec: PlatformFeedSpec, ruleId: string, matched: boolean, enrich?: Enrichment): RuleMatchItem[] {
  const rule = spec.rules.find((r) => r.id === ruleId);
  if (!rule) return [];
  const out: RuleMatchItem[] = [];
  for (const { p, base, ev } of eligibleItems(rows, cfg, spec, enrich)) {
    if (matches(ev, rule.conditions, rule.logic) !== matched) continue;
    out.push({ wooId: p.wooId, id: p.id, title: base.title, price: base.salePrice ?? base.price, quantity: base.quantity, brand: base.brand, orderStep: p.orderStep, weight: p.weight, link: p.link, source: ev.source });
  }
  return out;
}
