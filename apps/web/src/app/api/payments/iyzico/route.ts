// iyzico callbackUrl: ödeme formu sonrası TARAYICI buraya POST eder (body: token).
// Token retrieve ile doğrulanır, sipariş sonuçlandırılır, kullanıcı sonuca yönlendirilir.
import { redirect } from "next/navigation";
import { iyzicoProvider } from "@/lib/payments/iyzico";
import { finalizeOrder } from "@/lib/payments/finalize";

export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  let ok = false, orderId = "";
  try {
    const fd = await req.formData();
    const token = String(fd.get("token") ?? "");
    const v = await iyzicoProvider.verify({ token });
    orderId = v.orderId ?? "";
    if (orderId) {
      const r = await finalizeOrder(orderId, v);
      ok = r.ok && v.status === "success";
    }
  } catch { ok = false; }
  redirect(`/onboarding/payment/result?state=${ok ? "ok" : "fail"}${orderId ? `&order=${orderId}` : ""}`);
}
