import PageHeader from "@/components/layout/PageHeader";
import { getAutomations } from "./actions";
import { AutomationsClient } from "./AutomationsClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Otomasyonlar" };

export default async function AutomationsPage() {
  const automations = await getAutomations();
  return (
    <div>
      <PageHeader title="Otomasyonlar" parent="Araçlar" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sipariş <strong>koşullarına göre otomatik aksiyonlar</strong> tanımlayın. Havuza <strong>yeni bir sipariş
        düştüğünde</strong> (webhook veya senkron) aktif kurallar değerlendirilir; eşleşenlerin aksiyonları çalışır —
        örn. yüksek tutarlı siparişte uyarı, zararına satışta bildirim, eşleşen dükkâna otomatik iletim.
      </p>
      <AutomationsClient automations={automations} />
    </div>
  );
}
