import { notFound } from "next/navigation";
import { getPackage, getTryRate, convertUsdToTry, MODULES, type ModuleKey } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { startPayment } from "../actions";

export const dynamic = "force-dynamic";

export default async function SummaryPage({ searchParams }: { searchParams: Promise<{ pkg?: string; cycle?: string }> }) {
  const { pkg: pkgId, cycle = "monthly" } = await searchParams;
  if (!pkgId) notFound();
  const pkg = await getPackage(pkgId);
  if (!pkg) notFound();
  const usd = cycle === "yearly" ? pkg.priceYearlyUsd : pkg.priceMonthlyUsd;
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const tryAmount = rate ? convertUsdToTry(Number(usd), rate) : null;
  const moduleLabel = (k: ModuleKey) => MODULES.find((m) => m.key === k)?.label ?? k;

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Sipariş Özeti</h1>
      <Card>
        <CardHeader><CardTitle>{pkg.name} — {cycle === "yearly" ? "Yıllık" : "Aylık"}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex justify-between"><span className="text-muted-foreground">Fiyat (USD)</span><span>${usd}</span></div>
          <div className="flex justify-between font-semibold"><span>Ödenecek (TRY)</span><span>{tryAmount !== null ? `₺${tryAmount.toLocaleString("tr-TR")}` : "Kur alınamadı"}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Kullanım süresi</span><span>{cycle === "yearly" ? "12 ay" : "1 ay"}</span></div>
          <div>
            <div className="mb-1 text-sm text-muted-foreground">İçerilen modüller</div>
            <div className="flex flex-wrap gap-1.5">{pkg.modules.map((m) => <span key={m} className="rounded bg-secondary px-2 py-0.5 text-xs">{moduleLabel(m)}</span>)}</div>
          </div>
          <form action={startPayment} className="pt-2">
            <input type="hidden" name="packageId" value={pkg.id} />
            <input type="hidden" name="cycle" value={cycle} />
            <Button type="submit" className="w-full" disabled={tryAmount === null}>Ödeme Yap</Button>
          </form>
          {tryAmount === null && <p className="text-sm text-destructive">TCMB kuru alınamadı; lütfen sonra tekrar deneyin.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
