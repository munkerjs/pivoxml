import { redirect } from "next/navigation";
import { listChannelsPage, getTenantPortalAccess, getOrdersViewSettings } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { channelOrdersEnabled } from "@/lib/channels/ordersEnabled";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { AllOrders } from "./AllOrders";

export const dynamic = "force-dynamic";

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Siparişler" };

export default async function AllOrdersPage() {
  const gate = await requireModule("orders"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100, kind: "site" });
  const { rows: mps } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100, kind: "marketplace" });
  // Havuz tüm aktif kanalları (SmartStore hariç) kapsar; site/pazaryeri tek listede.
  const channels = [...rows, ...mps]
    .filter((c) => c.status && c.type !== "smartstore" && (c.type !== "woocommerce" || channelOrdersEnabled(c)))
    .map((c) => ({ id: c.id, name: c.name, type: c.type, logoUrl: c.settings?.panelIdentity?.logoUrl, storeUrl: c.storeUrl }));
  const portal = await getTenantPortalAccess(tid).catch(() => ({ enabled: false }));
  const view = await getOrdersViewSettings(tid).catch(() => ({ hiddenSources: [] }));

  return (
    <div>
      <PageHeader title="Siparişler" parent="Siteler" parentHref="/channels" />
      <p className="mb-4 text-sm text-muted-foreground">Tüm kanalların siparişleri (WooCommerce + pazaryerleri) tek havuzda toplanır; worker 30 dakikada bir tazeler.</p>
      <Card><CardContent>
        {channels.length === 0
          ? <p className="py-10 text-center text-sm text-muted-foreground">Aktif site/pazaryeri yok. Önce <a href="/channels" className="text-primary hover:underline">Siteler</a>&apos;den ya da <a href="/marketplaces" className="text-primary hover:underline">Pazaryeri</a>&apos;nden ekleyin.</p>
          : <AllOrders channels={channels} portalEnabled={portal.enabled} hiddenSources={view.hiddenSources} />}
      </CardContent></Card>
    </div>
  );
}
