import { redirect } from "next/navigation";
import { listRemovedPublications } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Monitor404 } from "./Monitor404";

export const dynamic = "force-dynamic";

export const metadata = { title: "404 Monitörü" };

export default async function Monitor404Page() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const rows = (await listRemovedPublications(tid)).map((r) => ({ ...r, removedAt: r.removedAt.toISOString() }));

  return (
    <div>
      <PageHeader title="404 Monitörü" parent="Raporlar" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Tedarikçi XML&apos;inden kaldırıldığı için sitelerinizde stoğu 0&apos;a çekilen yayınlanmış ürünler. Ürünler silinmez; tekrar gelirse otomatik yayına döner.
        <br />Ürün <strong>sitenizden silinmişse</strong> (manuel/SmartStore/Woo — senkronda 404), otomatik <strong>yayından düşürülür</strong> ve size <strong>bildirim</strong> gönderilir; ayrıntı ilgili kanalın <strong>Geçmiş</strong> sekmesinde görünür.
      </p>
      <Card><CardContent className="pt-6"><Monitor404 rows={rows} /></CardContent></Card>
    </div>
  );
}
