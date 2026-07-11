"use client";
import React from "react";
import Link from "next/link";
import { Sparkles, ArrowRight, Loader2 } from "lucide-react";
import type { CustomPricingConfig } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const money = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: number) => n.toLocaleString("tr-TR");

/** Kendi Paketini Oluştur — mode="preview": hesaplayıcı + kayıt CTA'sı; mode="buy": onboarding'de gerçek satın alma formu. */
export function CustomPackageBuilder({ cfg, mode, buyAction }: {
  cfg: CustomPricingConfig;
  mode: "preview" | "buy";
  buyAction?: (formData: FormData) => void | Promise<void>;
}) {
  const dims = cfg.dims.filter((d) => d.enabled);
  const [qty, setQty] = React.useState<Record<string, number>>(() => Object.fromEntries(dims.map((d) => [d.key, d.def])));
  const [cycle, setCycle] = React.useState<"monthly" | "yearly">("monthly");
  const [busy, setBusy] = React.useState(false);

  // Sunucudaki computeCustomMonthlyTry ile aynı saf hesap (fiyat yine de sunucuda yeniden hesaplanır).
  const lines = dims.map((d) => {
    const q = Math.min(Math.max(qty[d.key] ?? d.def, d.min), d.max);
    const blocks = Math.ceil(q / Math.max(1, d.blockSize));
    return { ...d, q, totalTry: blocks * d.priceTry };
  });
  const monthly = (Number(cfg.baseFeeTry) || 0) + lines.reduce((s, l) => s + l.totalTry, 0);
  const yearlyPerMonth = monthly * (1 - (Number(cfg.yearlyDiscountPct) || 0) / 100);
  const shown = cycle === "monthly" ? monthly : yearlyPerMonth;

  const set = (key: string, v: number) => setQty((s) => ({ ...s, [key]: v }));

  return (
    <div className="rounded-2xl border bg-card p-6 sm:p-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><Sparkles className="size-5" /></span>
        <div>
          <h3 className="text-lg font-semibold">Kendi Paketini Oluştur</h3>
          <p className="text-sm text-muted-foreground">İhtiyacın kadarını seç, sadece onun için öde. Tüm modüller dahildir.</p>
        </div>
        <div className="ml-auto inline-flex rounded-lg border bg-background p-1">
          <button type="button" onClick={() => setCycle("monthly")} className={cn("rounded-md px-3 py-1 text-sm font-medium", cycle === "monthly" && "bg-primary text-primary-foreground")}>Aylık</button>
          <button type="button" onClick={() => setCycle("yearly")} className={cn("rounded-md px-3 py-1 text-sm font-medium", cycle === "yearly" && "bg-primary text-primary-foreground")}>
            Yıllık{cfg.yearlyDiscountPct > 0 ? ` −%${cfg.yearlyDiscountPct}` : ""}
          </button>
        </div>
      </div>

      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
        {lines.map((d) => (
          <div key={d.key}>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span className="font-medium">{d.label}</span>
              <span className="tabular-nums text-muted-foreground"><strong className="text-foreground">{num(d.q)}</strong>{d.totalTry > 0 ? ` · ${money(d.totalTry)} ₺/ay` : " · dahil"}</span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range" min={d.min} max={d.max} step={d.step} value={d.q}
                onChange={(e) => set(d.key, Number(e.target.value))}
                className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-primary"
              />
              <input
                type="number" min={d.min} max={d.max} step={d.step} value={d.q}
                onChange={(e) => set(d.key, Number(e.target.value) || d.min)}
                className="w-24 rounded-md border border-input bg-transparent px-2 py-1 text-right text-sm tabular-nums focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{num(d.blockSize)} {d.label.toLocaleLowerCase("tr-TR")} başına {money(d.priceTry)} ₺/ay</p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-col items-center gap-4 rounded-xl bg-muted/40 p-5 sm:flex-row">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tabular-nums">{money(shown)} ₺</span>
            <span className="text-sm text-muted-foreground">/ay {cycle === "yearly" ? "(yıllık ödemede)" : ""}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Taban ücret {money(cfg.baseFeeTry)} ₺ dahil · KDV hariç{cycle === "yearly" ? ` · yıllık toplam ${money(yearlyPerMonth * 12)} ₺` : ""}
          </p>
        </div>
        <div className="sm:ml-auto">
          {mode === "preview" ? (
            <Button asChild size="lg"><Link href="/register">Bu paketle başla <ArrowRight className="size-4" /></Link></Button>
          ) : (
            <form action={async (fd) => { setBusy(true); try { await buyAction?.(fd); } finally { setBusy(false); } }}>
              <input type="hidden" name="cycle" value={cycle} />
              <input type="hidden" name="qty" value={JSON.stringify(qty)} />
              <Button type="submit" size="lg" disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : null} Bu Paketle Devam Et <ArrowRight className="size-4" /></Button>
            </form>
          )}
        </div>
      </div>
      {mode === "preview" && <p className="mt-2 text-center text-xs text-muted-foreground">Kayıt olduktan sonra bu paketi kurulum adımında aynı şekilde oluşturup ödemeye geçersiniz.</p>}
    </div>
  );
}
