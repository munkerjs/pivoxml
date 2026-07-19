// WooCommerce sipariş webhook alıcısı (gerçek-zamanlı). Woo, order.created/updated'ta buraya POST eder.
// Güvenlik: kanalın gizli anahtarıyla HMAC-SHA256 imza doğrulaması (x-wc-webhook-signature).
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getChannelForWebhook } from "@velocity/db";
import { parseWooOrder, ingestWooOrders } from "@/lib/orders/sync";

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
  if (wooTopic && wooTopic !== "order.created" && wooTopic !== "order.updated") {
    return NextResponse.json({ ok: true, ignored: wooTopic });
  }
  // Woo webhook kurulum "ping"i: body "webhook_id=..." gibi olur veya boştur → 200 dön.
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(rawBody) as Record<string, unknown>; } catch { return NextResponse.json({ ok: true, ping: true }); }
  if (!payload || typeof payload.id === "undefined") return NextResponse.json({ ok: true, ping: true });

  try {
    const count = await ingestWooOrders(ch.tenantId, channelId, [parseWooOrder(payload)]);
    return NextResponse.json({ ok: true, ingested: count });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
