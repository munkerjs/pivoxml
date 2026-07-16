"use server";
import { getFeed, getFeedAuthPassword, getFeedSampleCache, setFeedSampleCache } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { safeFetch } from "@/lib/safeFetch";
import { parseProducts, decodeXml, type ParsedProduct } from "@/lib/feeds/xml";

/** Örnek önbelleği ömrü. Örnek çekmek TÜM XML'i indirdiği için pahalı (bu yüzden önbellek var);
 *  ama süresiz olması bayat veri gösteriyordu → 30 dk denge. "Yenile" her zaman canlı çeker. */
const SAMPLE_TTL_MS = 30 * 60 * 1000;

export interface FetchSampleInput {
  xmlUrl: string;
  productNodePath?: string;
  username?: string;
  password?: string;
  headers?: Record<string, string>;
  userAgent?: string;
}

export async function fetchFeedSample(input: FetchSampleInput): Promise<{ ok: boolean; products?: ParsedProduct[]; detectedPath?: string; error?: string }> {
  if (!input.xmlUrl) return { ok: false, error: "XML URL gerekli." };
  try {
    const headers: Record<string, string> = { ...(input.headers ?? {}) };
    if (input.userAgent) headers["User-Agent"] = input.userAgent;
    if (input.username) headers["Authorization"] = "Basic " + Buffer.from(`${input.username}:${input.password ?? ""}`).toString("base64");
    // safeFetch: xmlUrl kullanıcı girdisi → SSRF koruması (runEngine/inspectProduct ile aynı).
    const res = await safeFetch(input.xmlUrl, { headers, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    // res.text() charset yoksa UTF-8 varsayar; UTF-16 feed'lerde bozulur → baytları sezerek çöz.
    const xml = decodeXml(new Uint8Array(await res.arrayBuffer()));
    const { products, detectedPath } = parseProducts(xml, input.productNodePath || undefined, 20);
    if (products.length === 0) return { ok: false, error: "Ürün bloğu bulunamadı (Ürün Bloğu yolunu girin)." };
    return { ok: true, products, detectedPath };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Kayıtlı bir feed'in config'ini (şifre dahil) sunucuda okuyup örnek çeker — gizli anahtar client'a gitmez.
 * Varsayılan olarak DB cache'inden döner (kota dostu); `force=true` ise XML'e yeniden istek atar ve cache'i tazeler.
 */
export async function fetchFeedSampleForFeed(feedId: string, force = false): Promise<{ ok: boolean; products?: ParsedProduct[]; detectedPath?: string; error?: string; cachedAt?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const feed = await getFeed(tid, feedId);
  if (!feed) return { ok: false, error: "Feed bulunamadı." };

  if (!force) {
    const { cache, cachedAt } = await getFeedSampleCache(tid, feedId);
    // TTL: önbellek eskiden SÜRESİZ dönüyordu → ekranda haftalar öncesinin stok/fiyatı görünüp
    // "XML eski" sanılmasına yol açıyordu. Artık bayatsa canlı XML'den tazelenir.
    const fresh = !!cachedAt && Date.now() - cachedAt.getTime() < SAMPLE_TTL_MS;
    if (cache && cache.products.length && fresh) {
      return { ok: true, products: cache.products, detectedPath: cache.detectedPath, cachedAt: cachedAt.toISOString() };
    }
  }

  const password = (await getFeedAuthPassword(tid, feedId)) ?? undefined;
  const res = await fetchFeedSample({
    xmlUrl: feed.xmlUrl,
    productNodePath: feed.productNodePath ?? undefined,
    username: feed.authUsername ?? undefined,
    password,
    headers: feed.authHeaders,
    userAgent: feed.userAgent ?? undefined,
  });
  if (res.ok && res.products && res.products.length) {
    await setFeedSampleCache(tid, feedId, { products: res.products, detectedPath: res.detectedPath ?? "" });
    return { ...res, cachedAt: new Date().toISOString() };
  }
  return res;
}
