"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { PricedPackage } from "@/lib/pricing-view";

export function PricingCards({ packages, ctaHref, ctaLabel = "Başla", selectAction }: {
  packages: PricedPackage[];
  ctaHref?: string;
  ctaLabel?: string;
  selectAction?: (formData: FormData) => void | Promise<void>;
}) {
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly");

  return (
    <>
      <div className="mb-8 flex justify-center">
        <div className="inline-flex rounded-lg border bg-card p-1">
          <button type="button" onClick={() => setCycle("monthly")} className={cn("rounded-md px-4 py-1.5 text-sm font-medium", cycle === "monthly" && "bg-primary text-primary-foreground")}>Aylık</button>
          <button type="button" onClick={() => setCycle("yearly")} className={cn("rounded-md px-4 py-1.5 text-sm font-medium", cycle === "yearly" && "bg-primary text-primary-foreground")}>Yıllık</button>
        </div>
      </div>
      <div className="grid gap-6 sm:grid-cols-3">
        {packages.map((p) => {
          const c = p[cycle];
          return (
            <div key={p.id} className="flex flex-col rounded-xl border bg-card p-6 text-center">
              <h3 className="font-semibold">{p.name}</h3>
              <div className="my-2 flex items-baseline justify-center gap-2">
                {c.discountActive && <span className="text-sm text-muted-foreground line-through">${c.basePerMonthUsd}</span>}
                <span className="text-3xl font-bold">${c.perMonthUsd}</span>
                <span className="text-sm font-normal text-muted-foreground">/ay</span>
              </div>
              {c.perMonthTry !== null && <div className="mb-1 text-sm text-muted-foreground">≈ ₺{c.perMonthTry.toLocaleString("tr-TR")}/ay</div>}
              {cycle === "yearly" && <div className="mb-2 text-xs text-muted-foreground">Yıllık faturalandırılır (${c.totalUsd}/yıl)</div>}
              {c.discountActive && <div className="mb-3"><span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">%{c.discountPct} indirim</span></div>}
              {p.description && <p className="mb-3 text-sm text-muted-foreground">{p.description}</p>}
              <ul className="mb-6 space-y-1.5 text-sm text-muted-foreground">
                {p.features.map((f) => <li key={f} className="flex items-center justify-center gap-1.5"><Check className="size-4 text-primary" />{f}</li>)}
              </ul>
              {selectAction ? (
                <form action={selectAction} className="mt-auto">
                  <input type="hidden" name="packageId" value={p.id} />
                  <input type="hidden" name="cycle" value={cycle} />
                  <Button type="submit" className="w-full">Seç</Button>
                </form>
              ) : (
                <Button asChild className="mt-auto"><Link href={ctaHref ?? "/register"}>{ctaLabel}</Link></Button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
