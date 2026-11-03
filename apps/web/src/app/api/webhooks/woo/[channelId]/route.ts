// WooCommerce sipariş webhook alıcısı (gerçek-zamanlı). Woo, order.created/updated'ta buraya POST eder.
// Güvenlik: kanalın gizli anahtarıyla HMAC-SHA256 imza doğrulaması (x-wc-webhook-signature).
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getChannelForWebhook } from "@velocity/db";
import { parseWooOrder, ingestWooOrders } from "@/lib/orders/sync";
import { noteProductsChanged, noteProductsDeleted } from "@/lib/siteFeeds/notify";
import { bumpSiteCache } from "@/lib/channels/siteCache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validSignature(rawBody: string, secret: string, header: string | null): boolean {
  if (!header) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
  const a = Buffer.from(expected), b = Buffer.from(header);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request, { params }: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await params;
  const ch = await getChannelForWebhook(channelId);
  if (!ch || ch.type !== "woocommerce") return NextResponse.json({ ok: false, error: "channel" }, { status: 404 });
  if (!ch.active) return NextResponse.json({ ok: false, error: "inactive" }, { status: 200 });

  const rawBody = await req.text();
  // İmza KOŞULSUZ ZORUNLU. Gizli anahtar tanımlı değilse webhook kabul edilmez (imzasız sipariş
  // enjeksiyonu engellenir — kanal oluştururken/ilk kurulumda secret üretilir).
  if (!ch.webhookSecret) {
    return NextResponse.json({ ok: false, error: "webhook_not_configured" }, { status: 401 });
  }
  if (!validSignature(rawBody, ch.webhookSecret, req.headers.get("x-wc-webhook-signature"))) {
    return NextResponse.json({ ok: false, error: "signature" }, { status: 401 });
  }
  // Topic guard (L69): yalnız sipariş oluşturma/güncelleme işlenir. İmza doğru olsa bile product.updated
  // gibi topic'ler sipariş akışını TETİKLEMEMELİ → 200 ile sessizce yok say. Başlık hiç yoksa (proxy
  // stripleyebilir) mevcut meşru akış bozulmasın diye yalnız DOLU + izin-dışı topic engellenir.
  const wooTopic = req.headers.get("x-wc-webhook-topic");
  // Ürün olayları → XML feed aynası (feed kapalıysa notify hiçbir şey yapmaz). Sipariş akışına girmez.
  if (wooTopic?.startsWith("product.")) {
    // Site detayı önbelleği: sitede ürün değişti (WP-admin'den elle de olabilir) → ürün listesi bayat.
    await bumpSiteCache(ch.storeUrl, ["products"]).catch(() => {});
    let p: { id?: unknown; parent_id?: unknown } = {};
    try { p = JSON.parse(rawBody) as typeof p; } catch { return NextResponse.json({ ok: true, ping: true }); }
    const id = Number(p.id), parent = Number(p.parent_id);
    if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ ok: true, ping: true });
    // Varyasyon olayı → üst ürünü tazele (varyasyonlarıyla birlikte okunur).
    if (wooTopic === "product.deleted" && !(parent > 0)) await noteProductsDeleted(ch.tenantId, channelId, [id]);
    else await noteProductsChanged(ch.tenantId, channelId, [parent > 0 ? parent : id]);
    return NextResponse.json({ ok: true, feed: wooTopic });
  }
  if (wooTopic && wooTopic !== "order.created" && wooTopic !== "order.updated") {
    return NextResponse.json({ ok: true, ignored: wooTopic });
  }
  // Woo webhook kurulum "ping"i: body "webhook_id=..." gibi olur veya boştur → 200 dön.
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(rawBody) as Record<string, unknown>; } catch { return NextResponse.json({ ok: true, ping: true }); }
  if (!payload || typeof payload.id === "undefined") return NextResponse.json({ ok: true, ping: true });

  // Site detayı önbelleği: yeni/güncellenen sipariş → sipariş listesi (ve stok düştüğü için ürünler) bayat.
  await bumpSiteCache(ch.storeUrl, ["orders", "products"]).catch(() => {});
  try {
    const count = await ingestWooOrders(ch.tenantId, channelId, [parseWooOrder(payload)]);
    // Sipariş stoğu düşürür ama Woo bunu "ürün güncellendi" olarak bildirmez → kalemlerdeki ürünleri feed için tazele.
    const items = Array.isArray(payload.line_items) ? (payload.line_items as { product_id?: unknown }[]) : [];
    await noteProductsChanged(ch.tenantId, channelId, items.map((li) => Number(li.product_id)));
    return NextResponse.json({ ok: true, ingested: count });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
