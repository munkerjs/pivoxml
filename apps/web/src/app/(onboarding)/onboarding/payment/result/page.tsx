// Ödeme dönüş sayfası (iki sanal POS için ortak): PayTR ok/fail yönlendirmesi + iyzico callback sonrası.
// Gerçek onay her zaman sunucu bildirimi/doğrulamasıyla işlenir; burada yalnız sipariş durumuna bakılır.
// BAŞARILI → "Ödeme tamamlandı, yönlendiriliyorsunuz" (2 sn) → kurulum devamı.
// BAŞARISIZ → ödeme ekranına GERİ gönderilir; hata mesajı orada gösterilir.
// PayTR'de kullanıcı OK sayfasına bildirimden önce dönebilir → beklerken sayfa kendini yeniler.
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { getDb, getOrder } from "@velocity/db";
import { postPaymentTarget } from "@/lib/subscription";

export const dynamic = "force-dynamic";

export const metadata = { title: "Ödeme Sonucu" };

export default async function PaymentResultPage({ searchParams }: { searchParams: Promise<{ state?: string; order?: string }> }) {
  const { state, order: orderId } = await searchParams;
  if (!orderId) notFound();
  const order = await getOrder(orderId, getDb());
  if (!order) notFound();

  // Başarısız (veya sağlayıcı fail sayfasına döndürdü) → ödeme ekranına geri; mesaj orada gösterilir.
  if (order.status === "failed" || state === "fail") {
    redirect(`/onboarding/payment?order=${orderId}&sub=${order.subscriptionId ?? ""}&err=1`);
  }

  if (order.status === "success") {
    const target = await postPaymentTarget(order.tenantId);
    return (
      <div className="mx-auto max-w-md text-center">
        <meta httpEquiv="refresh" content={`2;url=${target}`} />
        <CheckCircle2 className="mx-auto mb-4 size-14 text-emerald-600" />
        <h1 className="text-2xl font-bold tracking-tight">Ödeme tamamlandı 🎉</h1>
        <p className="mt-2 text-sm text-muted-foreground">Aboneliğiniz aktifleştirildi — kurulumun son adımına yönlendiriliyorsunuz…</p>
      </div>
    );
  }

  // Bildirim henüz işlenmedi → 3 sn'de bir yenile.
  return (
    <div className="mx-auto max-w-md text-center">
      <meta httpEquiv="refresh" content="3" />
      <Loader2 className="mx-auto mb-4 size-12 animate-spin text-primary" />
      <h1 className="text-2xl font-bold tracking-tight">Ödemeniz doğrulanıyor…</h1>
      <p className="mt-2 text-sm text-muted-foreground">Banka onayı bekleniyor; bu sayfa birkaç saniyede bir kendini yeniler.</p>
    </div>
  );
}
