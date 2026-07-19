import { listActivePackages, getTryRate } from "@velocity/db";
import { buildPricedPackages } from "@/lib/pricing-view";
import { PricingCards } from "@/components/PricingCards";
import { choosePackage } from "../actions";

export const dynamic = "force-dynamic";

// "Kendi Paketini Oluştur" ŞİMDİLİK ASKIDA — geri açmak için CustomPackageBuilder bloğunu geri koy
// (getCustomPricing + buildCustomModuleView + startCustomPayment ile, git geçmişinde mevcut).
export const metadata = { title: "Paket Seçimi" };

export default async function OnboardingPackagesPage() {
  const packages = await listActivePackages();
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const priced = buildPricedPackages(packages, rate);

  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Paketinizi seçin</h1>
      <p className="mb-8 text-muted-foreground">İşinize uyan paketi seçin; dilediğiniz zaman üst pakete geçebilirsiniz.</p>
      {priced.length === 0 ? (
        <p className="text-muted-foreground">Henüz aktif paket yok. Lütfen yöneticinizle iletişime geçin.</p>
      ) : (
        <PricingCards packages={priced} selectAction={choosePackage} />
      )}
    </div>
  );
}
