import { listActivePackages, getTryRate, convertUsdToTry, MODULES, type ModuleKey } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { choosePackage } from "../actions";

export const dynamic = "force-dynamic";

export default async function OnboardingPackagesPage() {
  const packages = await listActivePackages();
  let rate = 0;
  try { rate = (await getTryRate()).rate; } catch { rate = 0; }
  const moduleLabel = (k: ModuleKey) => MODULES.find((m) => m.key === k)?.label ?? k;

  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Paketinizi seçin</h1>
      <p className="mb-8 text-muted-foreground">İhtiyacınıza uygun paketle başlayın.</p>
      {packages.length === 0 ? (
        <p className="text-muted-foreground">Henüz aktif paket yok. Lütfen yöneticinizle iletişime geçin.</p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-3">
          {packages.map((p) => {
            const tryM = rate ? convertUsdToTry(Number(p.priceMonthlyUsd), rate) : null;
            return (
              <form key={p.id} action={choosePackage} className="flex flex-col rounded-xl border bg-card p-6">
                <input type="hidden" name="packageId" value={p.id} />
                <input type="hidden" name="cycle" value="monthly" />
                <h3 className="font-semibold">{p.name}</h3>
                <div className="my-2 text-2xl font-bold">${p.priceMonthlyUsd}<span className="text-sm font-normal text-muted-foreground">/ay</span></div>
                {tryM !== null && <div className="mb-3 text-sm text-muted-foreground">≈ ₺{tryM.toLocaleString("tr-TR")}/ay</div>}
                <ul className="mb-6 space-y-1.5 text-sm text-muted-foreground">
                  {p.modules.map((m) => <li key={m} className="flex items-center gap-1.5"><Check className="size-4 text-primary" />{moduleLabel(m)}</li>)}
                </ul>
                <Button type="submit" className="mt-auto">Seç</Button>
              </form>
            );
          })}
        </div>
      )}
    </div>
  );
}
