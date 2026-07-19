import PageHeader from "@/components/layout/PageHeader";
import { CustomersGrid } from "./CustomersGrid";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tüm Müşteriler" };

export default function CustomersPage() {
  return (
    <div>
      <PageHeader title="Tüm Müşteriler" parent="Müşteriler" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Tüm kanallardaki (WooCommerce + pazaryeri) siparişlerden <strong>otomatik türetilmiş</strong> müşteri listesi.
        Aynı e-posta/telefon tek müşteride toplanır; sipariş sayısı, toplam harcama, net kâr ve son sipariş görüntülenir.
      </p>
      <CustomersGrid />
    </div>
  );
}
