// Kontrol panelindeki abonelik durumu kartı: paket + kalan gün (dairesel gösterge) + yenileme/yükseltme.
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
  const warn = !grace && state.remainingDays <= 7;
  const periodDays = state.sub.billingCycle === "yearly" ? 365 : 30;
  const pct = grace ? 100 : Math.max(0, Math.min(100, (state.remainingDays / periodDays) * 100));

  // Dairesel gösterge (SVG) — kalan gün oranı.
  const R = 26, C = 2 * Math.PI * R;
  const ring = grace ? "text-destructive" : warn ? "text-amber-500" : "text-primary";
  const tone = grace ? "border-destructive/40 bg-destructive/[0.04]" : warn ? "border-amber-500/40 bg-amber-500/[0.04]" : "bg-card";

  return (
    <div className={`flex flex-wrap items-center gap-4 rounded-xl border p-4 ${tone}`}>
      {/* Dairesel kalan-gün göstergesi */}
      <div className="relative flex size-16 shrink-0 items-center justify-center">
        <svg className="size-16 -rotate-90" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r={R} fill="none" strokeWidth="5" className="stroke-muted" />
          <circle cx="32" cy="32" r={R} fill="none" strokeWidth="5" strokeLinecap="round"
            className={`stroke-current ${ring}`} strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} />
        </svg>
        <div className="absolute flex flex-col items-center leading-none">
          <span className={`text-lg font-bold tabular-nums ${grace ? "text-destructive" : warn ? "text-amber-600" : ""}`}>{days}</span>
          <span className="text-[9px] text-muted-foreground">gün</span>
        </div>
      </div>

      {/* Paket bilgisi */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <CalendarClock className={`size-4 shrink-0 ${grace ? "text-destructive" : "text-muted-foreground"}`} />
          <span className="truncate font-semibold">{state.sub.packageName}</span>
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{state.sub.billingCycle === "yearly" ? "Yıllık" : "Aylık"}</span>
        </div>
        <p className={`mt-0.5 text-sm ${grace ? "font-medium text-destructive" : warn ? "font-medium text-amber-600" : "text-muted-foreground"}`}>
          {grace ? `Süre doldu — panel ${days} gün daha açık` : warn ? `Yenileme zamanı — ${days} gün kaldı` : `Aboneliğiniz aktif · ${days} gün kaldı`}
        </p>
      </div>

      {/* Aksiyonlar */}
      <div className="flex shrink-0 gap-2">
        {canRenew && (
          <form action={startRenewalPayment}>
            <Button type="submit" size="sm" variant={grace ? "destructive" : "default"}><RefreshCw className="size-4" /> Yenile</Button>
          </form>
        )}
        <Button asChild size="sm" variant="outline"><Link href="/settings?tab=abonelik"><ArrowUpCircle className="size-4" /> Yükselt</Link></Button>
      </div>
    </div>
  );
}
