// Kargo etiketi servis route'u (yazdırma). Manuel (html) → Code128 + sipariş bilgisi; firma (pdf/zpl/png) → dönen etiketi servis eder.
import { NextResponse } from "next/server";
import { getOrderShipment, getOrderWithItems } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { code128Svg } from "@/lib/shipping-carriers/code128";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const esc = (s: string) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function GET(_req: Request, { params }: { params: Promise<{ shipmentId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) return NextResponse.json({ error: "auth" }, { status: 401 });
  const { shipmentId } = await params;
  const sh = await getOrderShipment(tid, shipmentId);
  if (!sh) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // Firma etiketi (base64) → doğrudan servis.
  if (sh.labelData && sh.labelFormat && sh.labelFormat !== "html") {
    const buf = Buffer.from(sh.labelData, "base64");
    const ct = sh.labelFormat === "pdf" ? "application/pdf" : sh.labelFormat === "png" ? "image/png" : "application/octet-stream";
    const headers: Record<string, string> = { "Content-Type": ct };
    if (sh.labelFormat === "zpl") headers["Content-Disposition"] = `attachment; filename="etiket-${sh.trackingNo ?? sh.id}.zpl"`;
    return new NextResponse(buf as unknown as BodyInit, { headers });
  }

  // Manuel/html → yazdırılabilir HTML + Code128.
  const order = await getOrderWithItems(tid, sh.orderId);
  const barcode = sh.barcode ?? sh.trackingNo ?? sh.id;
  const svg = code128Svg(barcode, { height: 70, module: 2 });
  const recipient = order?.customerName ?? "—";
  const address = esc(order?.shippingAddress ?? "");
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Etiket ${esc(barcode)}</title>
<style>
  @page { size: 100mm 100mm; margin: 4mm; }
  * { box-sizing: border-box; font-family: Arial, sans-serif; }
  body { margin: 0; padding: 8px; }
  .label { width: 92mm; border: 1px solid #000; padding: 8px; }
  .row { display: flex; justify-content: space-between; font-size: 12px; }
  .to { font-size: 14px; font-weight: bold; margin: 6px 0 2px; }
  .addr { font-size: 12px; white-space: pre-wrap; }
  .bc { text-align: center; margin-top: 10px; }
  .bc svg { max-width: 100%; height: 70px; }
  .code { text-align: center; font-size: 13px; letter-spacing: 2px; margin-top: 2px; }
  .print { margin: 10px 0; }
  @media print { .print { display: none; } }
</style></head><body>
<div class="print"><button onclick="window.print()">Yazdır</button></div>
<div class="label">
  <div class="row"><span><b>${esc(sh.providerType.toUpperCase())}</b></span><span>Sipariş: ${esc(order?.orderNumber ?? order?.externalOrderNo ?? "")}</span></div>
  <div class="to">Alıcı: ${esc(recipient)}</div>
  <div class="addr">${address}</div>
  <div class="bc">${svg}</div>
  <div class="code">${esc(barcode)}</div>
</div>
<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},300)})</script>
</body></html>`;
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
