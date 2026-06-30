"use server";
import { revalidatePath } from "next/cache";
import {
  getFeed, getFeedAuthPassword, updateFeed, listMappings, getRulesWithConditions, getTryRate,
  upsertFeedProduct, mapProduct, applyRules, applyFinance, dataHash,
  type FeedProductInput, type PField,
} from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { parseProducts } from "@/lib/feeds/xml";

export interface RunResult { ok: boolean; inserted?: number; updated?: number; skipped?: number; error?: string }

const sOrNull = (v?: string) => (v != null && v !== "" ? v : null);
const iOrNull = (v?: string) => (v != null && v !== "" ? Math.trunc(parseFloat(v.replace(",", ".")) || 0) : null);

export async function runFeedNow(feedId: string): Promise<RunResult> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const feed = await getFeed(tid, feedId);
  if (!feed) return { ok: false, error: "Feed bulunamadı." };
  if (!feed.xmlUrl) return { ok: false, error: "XML URL tanımlı değil." };

  const password = (await getFeedAuthPassword(tid, feedId)) ?? undefined;
  const headers: Record<string, string> = { ...(feed.authHeaders ?? {}) };
  if (feed.userAgent) headers["User-Agent"] = feed.userAgent;
  if (feed.authUsername) headers["Authorization"] = "Basic " + Buffer.from(`${feed.authUsername}:${password ?? ""}`).toString("base64");

  let xml: string;
  try {
    const res = await fetch(feed.xmlUrl, { headers });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    xml = await res.text();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  let products;
  try { products = parseProducts(xml, feed.productNodePath ?? undefined, feed.productBatchSize).products; }
  catch (e) { return { ok: false, error: "XML ayrıştırılamadı: " + (e as Error).message }; }

  const mappings = await listMappings(tid, feedId);
  const rules = await getRulesWithConditions(tid, feedId);
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }

  let inserted = 0, updated = 0, skipped = 0;
  for (const p of products) {
    const fields = p.fields as PField[];
    const mapped = mapProduct(fields, mappings);
    if (!mapped) { skipped++; continue; }
    const ruled = applyRules(fields, mapped.product, rules);
    if (ruled.skipped) { skipped++; continue; }
    const fin = applyFinance(ruled.product, feed.fallbackCurrency, rate);
    const matchValue = (fin.matchValue ?? "").trim();
    if (!matchValue) { skipped++; continue; }
    const input: FeedProductInput = {
      feedId, supplierId: feed.supplierId, matchValue,
      name: sOrNull(fin.name), sku: sOrNull(fin.sku), mpn: sOrNull(fin.mpn), brand: sOrNull(fin.brand),
      description: sOrNull(fin.description), shortDescription: sOrNull(fin.shortDescription),
      price: sOrNull(fin.price), priceConverted: sOrNull(fin.priceConverted), currency: sOrNull(fin.currency),
      vat: sOrNull(fin.vat), stock: iOrNull(fin.stock), minOrder: iOrNull(fin.minOrder), maxOrder: iOrNull(fin.maxOrder),
      stockUnit: sOrNull(fin.stockUnit), en: sOrNull(fin.en), boy: sOrNull(fin.boy), yukseklik: sOrNull(fin.yukseklik),
      genislik: sOrNull(fin.genislik), weight: sOrNull(fin.weight), extraShipping: sOrNull(fin.extraShipping),
      images: mapped.images, status: true, dataHash: dataHash(fin, mapped.images),
    };
    const res = await upsertFeedProduct(tid, input);
    if (res === "inserted") inserted++; else if (res === "updated") updated++; else skipped++;
  }

  await updateFeed(tid, feedId, {});
  revalidatePath(`/feeds/${feedId}/products`);
  return { ok: true, inserted, updated, skipped };
}
