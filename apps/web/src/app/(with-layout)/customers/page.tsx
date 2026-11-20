import PageHeader from "@/components/layout/PageHeader";
import { CustomersGrid } from "./CustomersGrid";
import { getCustomerTiers } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tüm Müşteriler" };

export default async function CustomersPage() {
  const cfg = await getCustomerTiers();
  const tiers = Object.fromEntries(cfg.tiers.map((t) => [t.id, { name: t.name, percent: t.percent }]));
  return (
    <div>
      <PageHeader title="Tüm Müşteriler" parent="Müşteriler" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Tüm kanallardaki (WooCommerce + pazaryeri) siparişlerden <strong>otomatik türetilmiş</strong> müşteri listesi.
        Aynı e-posta/telefon tek müşteride toplanır; sipariş sayısı, toplam harcama, net kâr ve son sipariş görüntülenir.
      </p>
      <CustomersGrid tiers={tiers} />
    </div>
  );
}
