import { redirect } from "next/navigation";
import { listAllFeedProductsPage, getAllFeedProductFacets, getAllFeedProductTabCounts } from "@velocity/db";
import { cachedMscFacets } from "@/lib/msc/facetsCache";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { listPublishTargets } from "../msc/actions";
import { PublishConsole } from "./PublishConsole";

export const dynamic = "force-dynamic";
export const metadata = { title: "Toplu Yayınlama" };

export default async function PublishConsolePage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");

  const [targets, poolFirst, poolFacets, poolCounts, mscFacets] = await Promise.all([
    listPublishTargets(),
    listAllFeedProductsPage(tid, { pageIndex: 0, pageSize: 10, view: "all", filters: { msc: "not" }, sort: { id: "stock", desc: true } }),
    getAllFeedProductFacets(tid),
    getAllFeedProductTabCounts(tid),
    cachedMscFacets(tid),
  ]);
  // WooCommerce siteleri (SmartStore toplu yayına kapalı).
  const wooTargets = targets.filter((t) => t.type !== "smartstore");

  return (
    <div>
      <PageHeader title="Toplu Yayınlama" parent="Ürünler" parentHref="/msc" />
      <p className="mb-4 text-sm text-muted-foreground">
        Solda ürünleri seç, sağda hedef siteyi ve WooCommerce ayarlarını (kategori, marka, vergi, öne çıkan, ekstra kâr, nitelikler) tanımla, tek tıkla toplu yayınla.
      </p>
      <PublishConsole targets={wooTargets} facets={mscFacets} poolData={{ initialData: poolFirst, facets: poolFacets, counts: poolCounts }} />
    </div>
  );
}
