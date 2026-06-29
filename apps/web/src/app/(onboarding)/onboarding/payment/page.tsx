import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { completePayment } from "../actions";

export const dynamic = "force-dynamic";

export default async function PaymentPage({ searchParams }: { searchParams: Promise<{ order?: string; sub?: string; err?: string }> }) {
  const { order, sub, err } = await searchParams;
  if (!order || !sub) notFound();
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Ödeme</h1>
      <Card>
        <CardHeader><CardTitle>Sandbox Ödeme</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Gerçek ödeme sağlayıcısı (iyzico/PayTR) yapılandırılana kadar test amaçlı sandbox kullanılır.</p>
          {err && <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">Ödeme başarısız oldu. Tekrar deneyin.</div>}
          <div className="flex gap-2">
            <form action={completePayment} className="flex-1">
              <input type="hidden" name="orderId" value={order} />
              <input type="hidden" name="subId" value={sub} />
              <input type="hidden" name="outcome" value="success" />
              <Button type="submit" className="w-full">Başarılı Öde</Button>
            </form>
            <form action={completePayment} className="flex-1">
              <input type="hidden" name="orderId" value={order} />
              <input type="hidden" name="subId" value={sub} />
              <input type="hidden" name="outcome" value="failure" />
              <Button type="submit" variant="outline" className="w-full">Başarısız (test)</Button>
            </form>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
