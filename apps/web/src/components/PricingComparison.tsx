// Fiyatlandırma: paket karşılaştırma matrisi — TÜM özellikler (grup grup) + TÜM limitler tek tek.
import React from "react";
import { Check, X } from "lucide-react";
import type { PackageMatrix } from "@/lib/pricing-view";

const fmtLimit = (v: number | null) => (v == null || v <= 0 ? "Sınırsız" : v.toLocaleString("tr-TR"));

export function PricingComparison({ matrix }: { matrix: PackageMatrix }) {
  const colCount = matrix.packageNames.length;
  if (colCount === 0) return null;
  return (
    <div className="mt-14">
      <h2 className="mb-2 text-center text-2xl font-bold tracking-tight">Paketleri karşılaştırın</h2>
      <p className="mx-auto mb-8 max-w-2xl text-center text-sm text-muted-foreground">
        Hangi pakette hangi özellik ve limit var — hepsi tek tabloda.
      </p>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40">
              <th className="w-1/3 px-4 py-3 text-left font-medium text-muted-foreground">Özellik</th>
              {matrix.packageNames.map((n) => <th key={n} className="px-4 py-3 text-center font-semibold">{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {matrix.moduleGroups.map((g) => (
              <React.Fragment key={g.group}>
                <tr className="border-b bg-muted/20">
                  <td colSpan={colCount + 1} className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.group}</td>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.key} className="border-b last:border-0">
                    <td className="px-4 py-2.5">{r.label}</td>
                    {r.per.map((has, i) => (
                      <td key={i} className="px-4 py-2.5 text-center">
                        {has
                          ? <Check className="mx-auto size-4 text-emerald-600" aria-label="var" />
                          : <X className="mx-auto size-4 text-muted-foreground/40" aria-label="yok" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </React.Fragment>
            ))}
            <tr className="border-b bg-muted/20">
              <td colSpan={colCount + 1} className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Limitler</td>
            </tr>
            {matrix.limits.map((l) => (
              <tr key={l.key} className="border-b last:border-0">
                <td className="px-4 py-2.5">{l.label}</td>
                {l.per.map((v, i) => (
                  <td key={i} className={`px-4 py-2.5 text-center tabular-nums ${v == null || v <= 0 ? "font-medium text-emerald-600" : ""}`}>{fmtLimit(v)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
