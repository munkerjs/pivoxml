import { redirect } from "next/navigation";
import { listChannelsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { AllOrders } from "./AllOrders";

export const dynamic = "force-dynamic";

export default async function AllOrdersPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100 });
  const channels = rows.filter((c) => c.status).map((c) => ({ id: c.id, name: c.name }));

  return (
    <div>
      <PageHeader title="Siparişler" parent="Siteler" parentHref="/channels" />
      <p className="mb-4 text-sm text-muted-foreground">Tüm aktif sitelerden çekilen son siparişler tek listede. Şimdilik WooCommerce siteleri desteklenir.</p>
      <Card><CardContent>
        {channels.length === 0
          ? <p className="py-10 text-center text-sm text-muted-foreground">Aktif site yok. Önce <a href="/channels" className="text-primary hover:underline">Siteler</a>&apos;den bir site ekleyin.</p>
          : <AllOrders channels={channels} />}
      </CardContent></Card>
    </div>
  );
}
