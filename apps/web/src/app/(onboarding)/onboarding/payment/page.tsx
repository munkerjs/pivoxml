import { headers } from "next/headers";
import Script from "next/script";
import { notFound, redirect } from "next/navigation";
import { getDb, getOrder } from "@velocity/db";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getProvider } from "@/lib/payments";
import { completePayment } from "../actions";

export const dynamic = "force-dynamic";

const money = (n: string) => parseFloat(n).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const metadata = { title: "Ödeme" };

export default async function PaymentPage({ searchParams }: { searchParams: Promise<{ order?: string; sub?: string; err?: string }> }) {
  const { order: orderId, sub, err } = await searchParams;
  if (!orderId) notFound();

  const session = await auth();
  const user = session?.user as { id?: string; email?: string; name?: string } | undefined;
  const order = await getOrder(orderId, getDb());
  if (!order || (user?.id && order.userId !== user.id)) notFound();
  if (order.status === "success") redirect("/onboarding/payment/result?state=ok&order=" + orderId);

  const provider = await getProvider();
  const h = await headers();
  // Ödeme callback URL'i ASLA request host'undan türetilmemeli: nginx X-Forwarded-Host set etmiyor →
  // arkadaki `Host` bazen `localhost:3100` (iç bağlanma) çıkıyor ve iyzico ödeme sonrası oraya dönüp
  // hata veriyordu. Yapılandırılmış prod URL'i (env) KULLAN; yalnız o yoksa (lokal) header'a düş.
  const envBase = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || process.env.APP_URL || process.env.BASE_URL || "").trim().replace(/\/+$/, "");
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const baseUrl = envBase || `${proto}://${host}`;
  const userIp = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "127.0.0.1";

  let checkout: { mode: string; redirectUrl?: string; iframeUrl?: string } = { mode: "inline" };
  let checkoutError: string | null = null;
  if (provider.kind !== "sandbox") {
    try {
      checkout = await provider.createCheckout({
        orderId, amountTry: order.amountTry, description: "Velocity Abonelik",
        email: user?.email ?? "musteri@velocity.app", userIp, baseUrl, buyerName: user?.name ?? null,
      });
    } catch (e) { checkoutError = (e as Error).message; }
  }

  // iyzico: DOĞRUDAN yönlendirme YOK — önce ödeme ÖZETİ göster, kullanıcı "Ödeme Yap" ile iyzico'ya
  // gitsin (istek: özet ekranı). Hata varsa da özet + "Tekrar Dene — Ödemeye Git" gösterilir.
  const showError = !!err || order.status === "failed";

  return (
    <div className={checkout.mode === "iframe" ? "mx-auto max-w-2xl" : "mx-auto max-w-md"}>
      <h1 className="mb-2 text-2xl font-bold tracking-tight">Ödeme</h1>
      <p className="mb-6 text-sm text-muted-foreground">Tutar: <strong className="text-foreground">₺{money(order.amountTry)}</strong> · Sipariş #{orderId.slice(0, 8)}</p>

      {showError && (
        <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <strong>Ödeme başarısız oldu.</strong> {order.errorMessage ?? "Kartınız reddedilmiş olabilir — bilgilerinizi kontrol edip tekrar deneyin."}
          {order.errorCode ? <span className="ml-1 text-xs opacity-70">(kod: {order.errorCode})</span> : null}
        </div>
      )}
      {checkoutError && (
        <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          Ödeme başlatılamadı: {checkoutError}
        </div>
      )}

      {/* iyzico: ödeme ÖZETİ + "Ödeme Yap" (doğrudan yönlendirme yerine). Buton iyzico güvenli sayfasına gider. */}
      {checkout.mode === "redirect" && checkout.redirectUrl && (
        <Card>
          <CardHeader><CardTitle>Ödeme Özeti</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Ürün</span><span>Velocity Abonelik</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Sipariş</span><span className="font-mono text-xs">#{orderId.slice(0, 8)}</span></div>
              <div className="mt-1 flex justify-between border-t pt-2 text-base font-semibold"><span>Toplam</span><span>₺{money(order.amountTry)}</span></div>
            </div>
            <Button asChild size="lg" className="w-full"><a href={checkout.redirectUrl}>{showError ? "Tekrar Dene — Ödemeye Git" : "Ödeme Yap"}</a></Button>
            <p className="text-center text-xs text-muted-foreground">Ödeme, iyzico’nun güvenli sayfasında tamamlanır. Kart bilgileriniz bize iletilmez.</p>
          </CardContent>
        </Card>
      )}

      {/* PayTR: güvenli iframe (resmi iframeResizer ile — 3DS sayfaları kesilmesin) */}
      {checkout.mode === "iframe" && checkout.iframeUrl && (
        <div className="overflow-hidden rounded-xl border bg-card">
          <iframe src={checkout.iframeUrl} id="paytriframe" className="min-h-[640px] w-full" frameBorder={0} scrolling="no" />
          <Script id="paytr-resizer" strategy="afterInteractive">{`(function(){var s=document.createElement('script');s.src='https://www.paytr.com/js/iframeResizer.min.js';s.onload=function(){try{window.iFrameResize({},'#paytriframe')}catch(e){}};document.body.appendChild(s);})();`}</Script>
        </div>
      )}

      {/* Sandbox (gerçek sağlayıcı yapılandırılmadıysa) */}
      {provider.kind === "sandbox" && (
        <Card>
          <CardHeader><CardTitle>Sandbox Ödeme</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">Gerçek ödeme sağlayıcısı (iyzico/PayTR) Genel Ayarlar &gt; Ödeme bölümünden yapılandırılana kadar test amaçlı sandbox kullanılır.</p>
            <div className="flex gap-2">
              <form action={completePayment} className="flex-1">
                <input type="hidden" name="orderId" value={orderId} />
                <input type="hidden" name="subId" value={sub ?? order.subscriptionId ?? ""} />
                <input type="hidden" name="outcome" value="success" />
                <Button type="submit" className="w-full">Başarılı Öde</Button>
              </form>
              <form action={completePayment} className="flex-1">
                <input type="hidden" name="orderId" value={orderId} />
                <input type="hidden" name="subId" value={sub ?? order.subscriptionId ?? ""} />
                <input type="hidden" name="outcome" value="failure" />
                <Button type="submit" variant="outline" className="w-full">Başarısız (test)</Button>
              </form>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
