"use server";
import { getMasterStockCard, getFeedProduct, getFeed, listMappings, getFeedAuthPassword, mapProduct, parseFeedPrice, normalizeCurrency, resolveNumberFormat, getFeedProductFormatOverrides, getRulesWithConditions, applyRules, type NumberFormat } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { safeFetch } from "@/lib/safeFetch";
import { buildFeedFetchHeaders } from "@/lib/feeds/auth";
import { streamProducts } from "@/lib/feeds/xmlStream";
import { flatten } from "@/lib/feeds/xml";

export interface SupplierPeek {
  found: boolean;
  matchValue: string;
  rawFields: { path: string; value: string }[];           // tedarikçinin GÖNDERDİĞİ ham XML alanları
  mapped: { price: string; priceParsed: string | null; stock: string; currency: string; name: string }; // eşleme + çözüm
  format: NumberFormat;                                     // feed sayı biçimi (auto/comma/dot)
  stored: { price: string | null; priceRaw: string | null; stock: number | null }; // kayıtlı (son çekim)
  pricesIncludeVat?: boolean;
  scanned?: number;
  elapsedMs?: number;
  error?: string;
}

const EMPTY = (): SupplierPeek => ({ found: false, matchValue: "", rawFields: [], mapped: { price: "", priceParsed: null, stock: "", currency: "", name: "" }, format: "auto", stored: { price: null, priceRaw: null, stock: null } });

/** Bu ürünü tedarikçinin CANLI XML'inde bul → ham alanları (FIYAT=974,985 gibi) + nasıl çözüldüğünü göster.
 *  "Güncellendi ama fiyat değişmedi / fiyat neden böyle" teşhisi için: kayıtlı ≠ canlı farkı görünür olur.
 *  Büyük XML'de ürün bulununca akış hemen durur (shouldStop). 150 sn üst sınır. */
export async function peekSupplierProduct(mscId: string): Promise<SupplierPeek> {
  const tid = await currentTenantId();
  if (!tid) return { ...EMPTY(), error: "Oturum yok." };
  const msc = await getMasterStockCard(tid, mscId);
  if (!msc?.sourceFeedProductId || !msc.feedId) return { ...EMPTY(), error: "Bu ürün bir tedarikçi feed'ine bağlı değil (manuel ürün)." };
  const fp = await getFeedProduct(tid, msc.sourceFeedProductId);
  if (!fp) return { ...EMPTY(), error: "Kaynak feed ürünü bulunamadı." };
  const target = (fp.matchValue ?? "").trim();
  const feed = await getFeed(tid, msc.feedId);
  if (!feed?.xmlUrl) return { ...EMPTY(), matchValue: target, error: "Feed XML adresi tanımlı değil." };
  const productTag = (feed.productNodePath ?? "").split(".").pop() ?? "";
  if (!productTag) return { ...EMPTY(), matchValue: target, error: "Ürün bloğu yolu tanımlı değil (Eşleştirme sekmesi)." };
  const mappings = await listMappings(tid, msc.feedId);
  const overrides = await getFeedProductFormatOverrides(tid, msc.feedId);
  const rules = await getRulesWithConditions(tid, msc.feedId);
  const password = (await getFeedAuthPassword(tid, msc.feedId)) ?? undefined;
  const nf = (feed.numberFormat ?? "auto") as NumberFormat;
  const stored = { price: fp.price ?? null, priceRaw: fp.priceRaw ?? null, stock: fp.stock ?? null };
  const started = Date.now();

  let res: Response;
  try {
    res = await safeFetch(feed.xmlUrl, { headers: buildFeedFetchHeaders(feed, password), signal: AbortSignal.timeout(150_000) });
  } catch (e) { return { ...EMPTY(), matchValue: target, format: nf, stored, error: `Tedarikçi XML'i çekilemedi: ${(e as Error).message}` }; }
  if (!res.ok || !res.body) return { ...EMPTY(), matchValue: target, format: nf, stored, error: `Tedarikçi XML'i çekilemedi: HTTP ${res.status}` };

  let hit: SupplierPeek | null = null;
  let scanned = 0;
  try {
    await streamProducts(res.body, productTag, (obj) => {
      if (hit) return;
      scanned++;
      const fields = flatten(obj) as { path: string; value: string }[];
      const { product } = mapProduct(fields, mappings);
      if ((product.matchValue ?? "").trim() !== target) return;
      const ruled = applyRules(fields, product, rules).product;
      const priceMapped = ruled.price ?? "";
      const format = resolveNumberFormat(normalizeCurrency(ruled.currency || feed.fallbackCurrency), nf, feed.numberFormatByCurrency, overrides[target]);
      const parsed = parseFeedPrice(priceMapped, ruled.vat, format, feed.pricesIncludeVat);
      hit = {
        found: true, matchValue: target,
        rawFields: fields.filter((f) => (f.value ?? "").trim() !== "").slice(0, 80),
        mapped: { price: priceMapped, priceParsed: parsed.price, stock: product.stock ?? "", currency: product.currency ?? "", name: product.name ?? "" },
        format, stored, pricesIncludeVat: feed.pricesIncludeVat, error: parsed.error,
      };
    }, undefined, () => hit != null);
  } catch (e) { if (!hit) return { ...EMPTY(), matchValue: target, format: nf, stored, scanned, error: `Tedarikçi XML'i okunamadı: ${(e as Error).message}` }; }

  if (!hit) return { ...EMPTY(), matchValue: target, format: nf, stored, scanned, elapsedMs: Date.now() - started, error: `Ürün canlı XML'de bulunamadı (${scanned.toLocaleString("tr")} ürün tarandı). Tedarikçi listeden çıkarmış olabilir.` };
  return { ...(hit as SupplierPeek), scanned, elapsedMs: Date.now() - started };
}
