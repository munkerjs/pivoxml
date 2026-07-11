// Kontrol panelindeki abonelik durumu kartı: paket + kalan gün + son 7 günde yenileme butonu.
import Link from "next/link";
import { CalendarClock, RefreshCw, ArrowUpCircle } from "lucide-react";
import type { SubscriptionState } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { startRenewalPayment } from "@/app/(onboarding)/onboarding/actions";

export function SubscriptionCard({ state }: { state: SubscriptionState }) {
  if (!state.sub || state.state === "none") return null;
  const grace = state.state === "grace";
  const days = grace ? state.graceDaysLeft : state.remainingDays;
  const canRenew = grace || state.remainingDays <= 7; // son 7 gün kala yenileme açılır
  const periodDays = state.sub.billingCycle === "yearly" ? 365 : 30;
  const pct = grace ? 0 : Math.max(0, Math.min(100, (state.remainingDays / periodDays) * 100));

  return (
    <div className={`mb-4 rounded-xl border p-4 ${grace ? "border-destructive/40 bg-destructive/5" : "bg-card"}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={`flex size-10 items-center justify-center rounded-lg ${grace ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>
          <CalendarClock className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-semibold">{state.sub.packageName}</span>
            <span className="text-xs text-muted-foreground">({state.sub.billingCycle === "yearly" ? "Yıllık" : "Aylık"})</span>
            {grace ? (
              <span className="text-sm font-medium text-destructive">Süre doldu — panel {days} gün daha açık</span>
            ) : (
              <span className={`text-sm ${state.remainingDays <= 7 ? "font-medium text-amber-600" : "text-muted-foreground"}`}>{days} gün kaldı</span>
            )}
          </div>
          <div className="mt-1.5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-muted">
            <div className={`h-full rounded-full ${grace ? "bg-destructive" : state.remainingDays <= 7 ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
          </div>
        </div>
        <div className="flex gap-2">
          {canRenew && (
            <form action={startRenewalPayment}>
              <Button type="submit" size="sm" variant={grace ? "destructive" : "default"}><RefreshCw className="size-4" /> Paketi Yenile</Button>
            </form>
          )}
          <Button asChild size="sm" variant="outline"><Link href="/settings?tab=abonelik"><ArrowUpCircle className="size-4" /> Paket Yükselt</Link></Button>
        </div>
      </div>
    </div>
  );
}
