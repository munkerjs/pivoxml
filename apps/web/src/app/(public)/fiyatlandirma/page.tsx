import { listActivePackages, getTryRate } from "@velocity/db";
import { buildPricedPackages, buildPackageMatrix } from "@/lib/pricing-view";
import { PricingCards } from "@/components/PricingCards";
import { PricingComparison } from "@/components/PricingComparison";

export const dynamic = "force-dynamic";

export const metadata = { title: "Fiyatlandırma" };

export default async function PricingPage() {
  const packages = await listActivePackages();
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const priced = buildPricedPackages(packages, rate);
  const matrix = buildPackageMatrix(packages);

  return (
    <section className="mx-auto max-w-6xl px-4 py-16">
      <div className="mb-10 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Fiyatlandırma</h1>
        <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
          İşinize uyan paketi seçin — hangi pakette hangi özellik ve limit olduğunu aşağıdaki tabloda tek tek görebilirsiniz.
        </p>
      </div>

      {priced.length > 0 && (
        <>
          <PricingCards packages={priced} ctaHref="/register" />
          <p className="mt-6 text-center text-sm text-muted-foreground">Yıllık seçilse de fiyatlar aylık baz üzerinden gösterilir.</p>
          <PricingComparison matrix={matrix} />
        </>
      )}

      {/* "Kendi Paketini Oluştur" ŞİMDİLİK ASKIDA — geri açmak için CustomPackageBuilder bloğunu geri koy. */}
      {priced.length === 0 && (
        <p className="text-center text-muted-foreground">Paketler yakında yayınlanacak.</p>
      )}
    </section>
  );
}
