import { redirect } from "next/navigation";
import { listRemovedPublications } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Monitor404 } from "./Monitor404";

export const dynamic = "force-dynamic";

export default async function Monitor404Page() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const rows = (await listRemovedPublications(tid)).map((r) => ({ ...r, removedAt: r.removedAt.toISOString() }));

  return (
    <div>
      <PageHeader title="404 Monitörü" parent="Raporlar" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Tedarikçi XML&apos;inden kaldırıldığı için sitelerinizde stoğu 0&apos;a çekilen yayınlanmış ürünler. Ürünler silinmez; tekrar gelirse otomatik yayına döner.
      </p>
      <Card><CardContent className="pt-6"><Monitor404 rows={rows} /></CardContent></Card>
    </div>
  );
}
