import { redirect } from "next/navigation";
import { listSalesReportChannels } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { lastNDays, normalizeRange } from "@/lib/reports/salesRange";
import PageHeader from "@/components/layout/PageHeader";
import SalesReportClient from "./SalesReportClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Satış Analizleri" };

export default async function SalesReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const sp = await searchParams;
  const channels = await listSalesReportChannels(tid);
  const hasRange = !!(sp.from && sp.to);
  const range = hasRange ? normalizeRange(sp.from, sp.to) : lastNDays(30);
  const channelId = channels.some((c) => c.id === sp.channel) ? sp.channel! : "";
  return (
    <div className="space-y-4">
      <PageHeader title="Satış Analizleri" parent="Raporlar" />
      <p className="max-w-4xl text-sm text-muted-foreground">
        Tüm sitelerinizden ve pazaryerlerinden gelen siparişler tek yerde: en çok satan ürünler, hiç satılmayanlar, ciro ve net kâr.
        Bir ürüne tıklayınca o dönemdeki satış grafiği açılır. Raporu Excel ya da PDF olarak indirebilirsiniz.
      </p>
      <SalesReportClient channels={channels} initial={{ range, channelId, preset: hasRange ? "custom" : "30" }} />
    </div>
  );
}
