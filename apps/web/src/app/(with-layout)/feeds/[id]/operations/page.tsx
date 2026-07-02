import { notFound, redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { getFeed, tenantHasModule } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { ManualTrigger } from "./ManualTrigger";
import { ProductInspector } from "./ProductInspector";

export const dynamic = "force-dynamic";

export default async function FeedOperationsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const canManual = await tenantHasModule(tid, "manual_trigger");

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{!canManual && <Lock className="size-4 text-muted-foreground" />}Manuel Tetikleme</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-muted-foreground">
            XML kaynağını şimdi okuyup ürünleri Ürün Havuzu&apos;na getirir. Zamanlanmış görevlerden bağımsız çalışır.
          </p>
          <ManualTrigger feedId={id} locked={!canManual} />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Ürün Teşhis / İnceleme</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-muted-foreground">
            Bir matchValue girin; o ürünün ham XML bloğunu, eşleştirme &amp; filtre kurallarından geçip geçmediğini ve girdiğiniz kâra göre elde edeceğiniz net kâr/iskonto hesabını gösterir.
          </p>
          <ProductInspector feedId={id} />
        </CardContent>
      </Card>
    </div>
  );
}
