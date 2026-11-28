// Trendyol paket etiketi (yazdırma): canlı paket bilgisinden 100×100 mm etiket — kargo takip no Code128 + alıcı adresi + kalemler.
// ?pkg=<paket no> (yoksa siparişin tüm kargolu paketleri art arda).
import { NextResponse } from "next/server";
import { getChannelCredentials, getOrderWithItems } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { code128Svg } from "@/lib/shipping-carriers/code128";
import { fetchTrendyolOrderPackages } from "@/lib/marketplace/trendyol/orderDetail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const esc = (s: string | null | undefined) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function GET(req: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) return NextResponse.json({ error: "auth" }, { status: 401 });
  const { orderId } = await params;
  const o = await getOrderWithItems(tid, orderId);
  if (!o || o.source !== "trendyol" || !o.channelId) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const c = await getChannelCredentials(tid, o.channelId);
  if (!c) return NextResponse.json({ error: "no_channel" }, { status: 404 });
  const want = new URL(req.url).searchParams.get("pkg");
  let pkgs;
  try { pkgs = await fetchTrendyolOrderPackages(c, o.orderNumber ?? o.externalOrderNo, o.orderDate ? new Date(o.orderDate) : null); }
  catch (e) { return new NextResponse(`Trendyol'a ulaşılamadı: ${esc((e as Error).message)}`, { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
  pkgs = pkgs.filter((p) => (want ? p.packageId === want : true) && p.trackingNumber);
  if (!pkgs.length) return new NextResponse("Bu pakette kargo takip numarası yok (Trendyol henüz atamamış olabilir).", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const labels = pkgs.map((p) => {
    const a = p.shipment;
    const addr = a ? [a.address, [a.neighborhood, a.district, a.city].filter(Boolean).join(" / ")].filter(Boolean).join("\n") : "";
    const lines = p.lines.map((l) => `<li>${l.quantity} × ${esc(l.name)}${l.barcode ? ` <small>(${esc(l.barcode)})</small>` : ""}</li>`).join("");
    return `<div class="label">
  <div class="row"><b>${esc(p.cargoProvider ?? "Kargo")}</b><span>Sipariş: ${esc(p.orderNumber)}</span></div>
  <div class="row"><span>Paket: ${esc(p.packageId)}</span>${p.cargoDeci != null ? `<span>Desi: ${p.cargoDeci}</span>` : ""}</div>
  <div class="to">Alıcı: ${esc(a?.name ?? p.customerName)}</div>
  <div class="addr">${esc(addr)}</div>
  ${a?.phone ? `<div class="addr">Tel: ${esc(a.phone)}</div>` : ""}
  <div class="bc">${code128Svg(p.trackingNumber!, { height: 70, module: 2 })}</div>
  <div class="code">${esc(p.trackingNumber)}</div>
  <ul class="items">${lines}</ul>
</div>`;
  }).join("");
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Etiket ${esc(o.orderNumber)}</title>
<style>
  @page { size: 100mm 100mm; margin: 4mm; }
  * { box-sizing: border-box; font-family: Arial, sans-serif; }
  body { margin: 0; padding: 8px; }
  .label { width: 92mm; border: 1px solid #000; padding: 8px; page-break-after: always; margin-bottom: 8px; }
  .row { display: flex; justify-content: space-between; font-size: 12px; }
  .to { font-size: 14px; font-weight: bold; margin: 6px 0 2px; }
  .addr { font-size: 12px; white-space: pre-wrap; }
  .bc { text-align: center; margin-top: 8px; }
  .bc svg { max-width: 100%; height: 70px; }
  .code { text-align: center; font-size: 13px; letter-spacing: 2px; margin-top: 2px; }
  .items { font-size: 10px; margin: 6px 0 0; padding-left: 14px; }
  .print { margin: 10px 0; }
  @media print { .print { display: none; } }
</style></head><body>
<div class="print"><button onclick="window.print()">Yazdır</button></div>
${labels}
<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},300)})</script>
</body></html>`;
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
