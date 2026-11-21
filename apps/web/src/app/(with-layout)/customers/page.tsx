import PageHeader from "@/components/layout/PageHeader";
import { CustomersGrid } from "./CustomersGrid";
import { getCustomerTiers, getSiteCustomersSyncedAt } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tüm Müşteriler" };

export default async function CustomersPage() {
  const [cfg, syncedAt] = await Promise.all([getCustomerTiers(), getSiteCustomersSyncedAt()]);
  const tiers = Object.fromEntries(cfg.tiers.map((t) => [t.id, { name: t.name, percent: t.percent }]));
  return (
    <div>
      <PageHeader title="Tüm Müşteriler" parent="Müşteriler" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Tüm kanallardaki (WooCommerce + pazaryeri) siparişlerden <strong>otomatik türetilmiş</strong> müşteri listesi.
        Aynı e-posta/telefon tek müşteride toplanır; sipariş sayısı, toplam harcama, net kâr ve son sipariş görüntülenir.
        Sitelerinize üye olup hiç sipariş vermemiş kişiler de listelenir; sepet ve son aktiflik bilgisi sitelerden 30 dakikada bir alınır.
      </p>
      <CustomersGrid tiers={tiers} syncedAt={syncedAt} />
    </div>
  );
}
