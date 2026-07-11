// iyzico callbackUrl: ödeme formu sonrası TARAYICI buraya POST eder (body: token).
// Token retrieve ile doğrulanır, sipariş sonuçlandırılır. BAŞARILI → sonuç sayfası (yönlendirme ekranı);
// BAŞARISIZ → ödeme ekranına geri (hata mesajı orada gösterilir) — PayTR ile aynı akış.
import { redirect } from "next/navigation";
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
  if (ok) redirect(`/onboarding/payment/result?state=ok&order=${orderId}`);
  redirect(orderId ? `/onboarding/payment?order=${orderId}&sub=${subId}&err=1` : `/onboarding/packages?err=payment`);
}
