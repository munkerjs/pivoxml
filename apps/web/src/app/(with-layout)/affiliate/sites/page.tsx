import PageHeader from "@/components/layout/PageHeader";
import { listAffiliatePublications, listChannelsPage } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { SitesManager } from "./SitesManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Siteler" };

export default async function AffiliateSitesPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const [channels, pubs] = tid
    ? await Promise.all([listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site", purpose: "affiliate", sort: { id: "name", desc: false } }), listAffiliatePublications(tid)])
    : [{ rows: [] }, []];
  // Site başına yayın özeti (kaldırılanlar sayılmaz).
  const stats: Record<string, { published: number; failed: number }> = {};
  for (const p of pubs) {
    if (p.status === "removed") continue;
    const s = (stats[p.channelId] ??= { published: 0, failed: 0 });
    if (p.lastError) s.failed++; else s.published++;
  }
  return (
    <div>
      <PageHeader title="Siteler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Affiliate ürünlerin yayınlandığı WordPress (WooCommerce) siteleri. Bu siteler PivoXML&apos;in e-ticaret tarafında
        (ürün yayını, senkron, siparişler, feedler) görünmez; e-ticaret siteleri de burada görünmez. Her sitenin içerik dilini
        ve Amazon takip kimliklerini buradan ayarlayın.
      </p>
      <SitesManager sites={channels.rows} stats={stats} />
    </div>
  );
}
