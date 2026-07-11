// PayTR Bildirim URL'i (mağaza panelinde bu adres tanımlanmalı): sunucudan sunucuya POST.
// Hash doğrulanır, sipariş sonuçlandırılır; PayTR'nin tekrar denememesi için düz metin "OK" dönülür.
import { paytrProvider } from "@/lib/payments/paytr";
import { finalizeOrder } from "@/lib/payments/finalize";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  try {
    const fd = await req.formData();
    const payload: Record<string, string> = {};
    fd.forEach((v, k) => { payload[k] = String(v); });
    const v = await paytrProvider.verify(payload);
    if (v.errorCode === "PAYTR_BAD_HASH") return new Response("PAYTR notification failed: bad hash", { status: 400 });
    if (v.orderId) await finalizeOrder(v.orderId, v);
    // Sipariş bulunamasa bile OK dönmezsek PayTR sonsuz tekrar dener; hata zaten loglu (order.raw yok).
    return new Response("OK");
  } catch (e) {
    return new Response(`PAYTR notification error: ${(e as Error).message}`, { status: 500 });
  }
}
