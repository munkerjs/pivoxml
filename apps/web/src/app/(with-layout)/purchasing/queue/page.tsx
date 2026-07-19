import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { listReorderSuggestions } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import QueueClient from "./QueueClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tedarik Kuyruğu" };

export default async function PurchaseQueuePage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const groups = await listReorderSuggestions(tid);
  return (
    <div className="space-y-6">
      <PageHeader title="Tedarik Kuyruğu" parent="Tedarik Yönetimi" />
      <p className="max-w-3xl text-sm text-muted-foreground">
        Stoğu belirlenen minimum seviyenin altına düşen <strong>yayınlı</strong> ürünler, tedarikçilerine göre gruplanır.
        Adetleri gözden geçirip tek tıkla <strong>satın alma siparişi</strong> oluşturabilirsiniz. Önerilen adet = (min. stok × 2) − mevcut stok.
      </p>
      <QueueClient groups={groups} />
    </div>
  );
}
