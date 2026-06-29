import Link from "next/link";
import { Check } from "lucide-react";
import { listActivePackages, getTryRate, convertUsdToTry, MODULES, type ModuleKey } from "@velocity/db";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const packages = await listActivePackages();
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const moduleLabel = (k: ModuleKey) => MODULES.find((m) => m.key === k)?.label ?? k;

  if (packages.length === 0) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Fiyatlandırma</h1>
        <p className="mt-4 text-muted-foreground">Paketler yakında yayınlanacak.</p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-16">
      <h1 className="mb-10 text-center text-2xl font-bold tracking-tight">Fiyatlandırma</h1>
      <div className="grid gap-6 sm:grid-cols-3">
        {packages.map((p) => {
          const tryMonthly = rate ? convertUsdToTry(Number(p.priceMonthlyUsd), rate) : null;
          return (
            <div key={p.id} className="flex flex-col rounded-xl border bg-card p-6 text-center">
              <h3 className="font-semibold">{p.name}</h3>
              <div className="my-3 text-3xl font-bold">${p.priceMonthlyUsd}<span className="text-sm font-normal text-muted-foreground">/ay</span></div>
              {tryMonthly !== null && <div className="-mt-2 mb-3 text-sm text-muted-foreground">≈ ₺{tryMonthly.toLocaleString("tr-TR")}/ay</div>}
              {p.description && <p className="mb-3 text-sm text-muted-foreground">{p.description}</p>}
              <ul className="mb-6 space-y-2 text-sm text-muted-foreground">
                {p.modules.map((m) => (
                  <li key={m} className="flex items-center justify-center gap-1.5"><Check className="size-4 text-primary" />{moduleLabel(m)}</li>
                ))}
              </ul>
              <Button asChild className="mt-auto"><Link href="/register">Başla</Link></Button>
            </div>
          );
        })}
      </div>
      <p className="mt-8 text-center text-sm text-muted-foreground">USD fiyatlar; ödeme TRY olarak alınır (TCMB kuru).</p>
    </section>
  );
}
