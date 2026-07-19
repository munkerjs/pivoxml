// Kilitli hesap ekranı: dönem + ek süre (grace) doldu → yalnız buradan devam edilir.
// Panel layout'u locked durumda her sayfadan buraya yönlendirir; yönetici paket atarsa kilit kalkar.
import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock, RefreshCw, Package } from "lucide-react";
import { getPlatformSettings, getSubscriptionState, getPackage, priceForCycle, getTryRate, convertUsdToTry } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { startRenewalPayment } from "../onboarding/actions";

export const dynamic = "force-dynamic";

const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const metadata = { title: "Paket Yenileme" };

export default async function RenewPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const { err } = await searchParams;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const s = await getPlatformSettings();
  const state = await getSubscriptionState(tid, s.gracePeriodDays ?? 7);
  // Kilitli değilse (yenilendi / admin paket attı) panele dön.
  if (state.state === "active") redirect("/dashboard");
  if (state.state === "none") redirect("/onboarding/packages");

  const pkg = state.sub ? await getPackage(state.sub.packageId) : null;
  let priceTry: number | null = null;
  if (pkg && state.sub) {
    try {
      const rate = (await getTryRate()).rate;
      priceTry = convertUsdToTry(priceForCycle(pkg, state.sub.billingCycle).effectiveTotalUsd, rate);
    } catch { priceTry = null; }
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive"><Lock className="size-7" /></span>
        <h1 className="text-2xl font-bold tracking-tight">Paket süreniz doldu</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Panele erişim, ödeme yapılana kadar kilitlendi. Paketinizi yenileyerek kaldığınız yerden devam edebilirsiniz —
          verileriniz güvende, hiçbir şey silinmedi.
        </p>
      </div>

      {err === "fx" && <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">Kur bilgisi alınamadı — lütfen tekrar deneyin.</div>}

      <Card>
        <CardContent className="space-y-4 pt-6">
          {state.sub && (
            <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-3 text-sm">
              <span className="flex items-center gap-2"><Package className="size-4 text-primary" /> {state.sub.packageName} ({state.sub.billingCycle === "yearly" ? "Yıllık" : "Aylık"})</span>
              {priceTry != null && <strong>₺{money(priceTry)}</strong>}
            </div>
          )}
          <form action={startRenewalPayment}>
            <Button type="submit" size="lg" className="w-full"><RefreshCw className="size-4" /> Paketi Yenile ve Öde</Button>
          </form>
          <p className="text-center text-xs text-muted-foreground">
            Farklı bir paket mi istiyorsunuz? <Link href="/onboarding/packages" className="font-medium text-foreground hover:underline">Paketleri görün</Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
