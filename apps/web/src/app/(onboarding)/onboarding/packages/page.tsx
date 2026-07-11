import { listActivePackages, getTryRate, getCustomPricing } from "@velocity/db";
import { buildPricedPackages, buildCustomModuleView } from "@/lib/pricing-view";
import { PricingCards } from "@/components/PricingCards";
import { CustomPackageBuilder } from "@/components/CustomPackageBuilder";
import { choosePackage, startCustomPayment } from "../actions";

export const dynamic = "force-dynamic";

export default async function OnboardingPackagesPage() {
  const [packages, custom] = await Promise.all([listActivePackages(), getCustomPricing()]);
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const priced = buildPricedPackages(packages, rate);

  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Paketinizi seçin</h1>
      <p className="mb-8 text-muted-foreground">Hazır paketlerden birini seçin ya da ihtiyacınıza göre kendi paketinizi oluşturun.</p>
      {priced.length === 0 && !custom.enabled ? (
        <p className="text-muted-foreground">Henüz aktif paket yok. Lütfen yöneticinizle iletişime geçin.</p>
      ) : (
        <>
          {priced.length > 0 && <PricingCards packages={priced} selectAction={choosePackage} />}
          {custom.enabled && (
            <div className="mt-10">
              <CustomPackageBuilder cfg={custom} modules={buildCustomModuleView(custom)} mode="buy" buyAction={startCustomPayment} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
