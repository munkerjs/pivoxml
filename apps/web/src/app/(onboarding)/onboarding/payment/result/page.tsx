// Ödeme dönüş sayfası (PayTR ok/fail yönlendirmesi + iyzico callback sonrası).
// Gerçek onay her zaman sunucu bildirimiyle işlenir; burada sipariş durumuna bakılır.
// PayTR'de kullanıcı OK sayfasına bildirimden ÖNCE dönebilir → sipariş hâlâ beklemedeyse sayfa kendini yeniler.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { getDb, getOrder } from "@velocity/db";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function PaymentResultPage({ searchParams }: { searchParams: Promise<{ state?: string; order?: string }> }) {
  const { state, order: orderId } = await searchParams;
  if (!orderId) notFound();
  const order = await getOrder(orderId, getDb());
  if (!order) notFound();

  if (order.status === "success") redirect("/onboarding/company");

  const failed = order.status === "failed" || state === "fail";
  if (failed) {
    return (
      <div className="mx-auto max-w-md text-center">
        <XCircle className="mx-auto mb-4 size-12 text-destructive" />
        <h1 className="text-2xl font-bold tracking-tight">Ödeme tamamlanamadı</h1>
        <p className="mt-2 text-sm text-muted-foreground">{order.errorMessage ?? "Ödeme reddedildi veya iptal edildi. Tekrar deneyebilirsiniz."}</p>
        <Button asChild className="mt-6"><Link href={`/onboarding/payment?order=${orderId}&sub=${order.subscriptionId ?? ""}&err=1`}>Tekrar dene</Link></Button>
      </div>
    );
  }

  // Bildirim henüz işlenmedi → 3 sn'de bir yenile.
  return (
    <div className="mx-auto max-w-md text-center">
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <meta httpEquiv="refresh" content="3" />
      <Loader2 className="mx-auto mb-4 size-12 animate-spin text-primary" />
      <h1 className="text-2xl font-bold tracking-tight">Ödemeniz doğrulanıyor…</h1>
      <p className="mt-2 text-sm text-muted-foreground">Banka onayı bekleniyor; bu sayfa birkaç saniyede bir kendini yeniler.</p>
      <CheckCircle2 className="sr-only" />
    </div>
  );
}
