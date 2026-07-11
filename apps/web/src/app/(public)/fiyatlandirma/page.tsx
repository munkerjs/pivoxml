import { listActivePackages, getTryRate, getCustomPricing } from "@velocity/db";
import { buildPricedPackages, buildCustomModuleView } from "@/lib/pricing-view";
import { PricingCards } from "@/components/PricingCards";
import { CustomPackageBuilder } from "@/components/CustomPackageBuilder";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const [packages, custom] = await Promise.all([listActivePackages(), getCustomPricing()]);
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const priced = buildPricedPackages(packages, rate);

  return (
    <section className="mx-auto max-w-6xl px-4 py-16">
      <div className="mb-10 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Fiyatlandırma</h1>
        <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
          Hazır bir paketle hızlıca başlayın ya da ihtiyacınız kadarını seçip kendi paketinizi oluşturun — sadece kullandığınız kadar ödersiniz.
        </p>
      </div>

      {priced.length > 0 && (
        <>
          <PricingCards packages={priced} ctaHref="/register" />
          <p className="mt-6 text-center text-sm text-muted-foreground">USD fiyatlar; ödeme TRY olarak alınır (TCMB kuru). Yıllık seçilse de fiyatlar aylık baz üzerinden gösterilir.</p>
        </>
      )}

      {custom.enabled && (
        <div className="mt-14">
          <div className="mb-6 flex items-center gap-4">
            <div className="h-px flex-1 bg-border" />
            <span className="text-sm font-medium text-muted-foreground">ya da</span>
            <div className="h-px flex-1 bg-border" />
          </div>
          <CustomPackageBuilder cfg={custom} modules={buildCustomModuleView(custom)} mode="preview" />
        </div>
      )}

      {priced.length === 0 && !custom.enabled && (
        <p className="text-center text-muted-foreground">Paketler yakında yayınlanacak.</p>
      )}
    </section>
  );
}
