import Link from "next/link";
import { listChannelsPage, tenantHasModule } from "@velocity/db";
import { auth } from "@/auth";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { currentTenantId } from "@/lib/tenant";
import { ChannelsGrid } from "./ChannelsGrid";
import { UpdateAllSitesButton } from "./UpdateAllSitesButton";
import { requireModule } from "@/lib/moduleGate";

export const dynamic = "force-dynamic";

export const metadata = { title: "Siteler" };

export default async function ChannelsPage() {
  const gate = await requireModule("channels"); if (gate) return gate;
  const tid = await currentTenantId();
  const session = await auth();
  const isAdmin = !!(session?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin;
  const affiliateOn = !!tid && (isAdmin || (await tenantHasModule(tid, "affiliate")));
  // Affiliate siteleri bu listede yok (yalnız Affiliate Marketing'de) → kaç tane olduğunu söyle, kaybolmuş sanılmasın.
  const affiliateCount = affiliateOn && tid ? (await listChannelsPage(tid, { pageIndex: 0, pageSize: 1, kind: "site", purpose: "affiliate" })).total : 0;
  return (
    <div>
      <PageHeader title="Siteler" />
      <p className="mb-4 text-sm text-muted-foreground">Satış sitelerinizi (WooCommerce) bağlayın. Ürünleri buradaki sitelere yayınlayacağız.</p>
      {affiliateCount > 0 && (
        <p className="mb-4 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {affiliateCount} affiliate siteniz bu listede görünmez; onları{" "}
          <Link href="/affiliate/sites" className="font-medium text-foreground underline underline-offset-2">Affiliate Marketing &gt; Siteler</Link> altında yönetin.
        </p>
      )}
      <UpdateAllSitesButton />
      <Card><CardContent><ChannelsGrid affiliateOn={affiliateOn} /></CardContent></Card>
    </div>
  );
}
