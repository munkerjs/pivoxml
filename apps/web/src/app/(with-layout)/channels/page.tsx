import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ChannelsGrid } from "./ChannelsGrid";
import { UpdateAllSitesButton } from "./UpdateAllSitesButton";
import { requireModule } from "@/lib/moduleGate";

export const dynamic = "force-dynamic";

export const metadata = { title: "Siteler" };

export default async function ChannelsPage() {
  const gate = await requireModule("channels"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Siteler" />
      <p className="mb-4 text-sm text-muted-foreground">Satış sitelerinizi (WooCommerce) bağlayın. Ürünleri buradaki sitelere yayınlayacağız.</p>
      <UpdateAllSitesButton />
      <Card><CardContent><ChannelsGrid /></CardContent></Card>
    </div>
  );
}
