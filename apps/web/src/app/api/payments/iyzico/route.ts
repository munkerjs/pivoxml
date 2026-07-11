// iyzico callbackUrl: ödeme formu sonrası TARAYICI buraya POST eder (body: token).
// Token retrieve ile doğrulanır, sipariş sonuçlandırılır. BAŞARILI → sonuç sayfası (yönlendirme ekranı);
// BAŞARISIZ → ödeme ekranına geri (hata mesajı orada gösterilir) — PayTR ile aynı akış.
// NOT: 303 şart — POST'a 307 dönersek tarayıcı hedef sayfaya yeniden POST atar.
import { getDb, getOrder } from "@velocity/db";
import { iyzicoProvider } from "@/lib/payments/iyzico";
import { finalizeOrder } from "@/lib/payments/finalize";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  let ok = false, orderId = "", subId = "";
  try {
    const fd = await req.formData();
    const token = String(fd.get("token") ?? "");
    const v = await iyzicoProvider.verify({ token });
    orderId = v.orderId ?? "";
    if (orderId) {
      const r = await finalizeOrder(orderId, v);
      ok = r.ok && v.status === "success";
      subId = (await getOrder(orderId, getDb()))?.subscriptionId ?? "";
    }
  } catch { ok = false; }
  const target = ok
    ? `/onboarding/payment/result?state=ok&order=${orderId}`
    : orderId ? `/onboarding/payment?order=${orderId}&sub=${subId}&err=1` : `/onboarding/packages?err=payment`;
  return Response.redirect(new URL(target, req.url), 303);
}
