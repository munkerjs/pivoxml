import { listActivePackages, getTryRate } from "@velocity/db";
import { buildPricedPackages } from "@/lib/pricing-view";
import { PricingCards } from "@/components/PricingCards";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const packages = await listActivePackages();
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const priced = buildPricedPackages(packages, rate);

  if (priced.length === 0) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Fiyatlandırma</h1>
        <p className="mt-4 text-muted-foreground">Paketler yakında yayınlanacak.</p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-16">
      <h1 className="mb-8 text-center text-2xl font-bold tracking-tight">Fiyatlandırma</h1>
      <PricingCards packages={priced} ctaHref="/register" />
      <p className="mt-8 text-center text-sm text-muted-foreground">USD fiyatlar; ödeme TRY olarak alınır (TCMB kuru). Yıllık seçilse de fiyatlar aylık baz üzerinden gösterilir.</p>
    </section>
  );
}
