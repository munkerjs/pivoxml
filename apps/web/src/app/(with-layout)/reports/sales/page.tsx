import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { listActiveWooChannels } from "./actions";
import SalesReportClient from "./SalesReportClient";

export const dynamic = "force-dynamic";

export default async function SalesReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const channels = await listActiveWooChannels();
  return (
    <div className="space-y-6">
      <PageHeader title="Satış Analizi" parent="Raporlar" />
      <SalesReportClient channels={channels} />
    </div>
  );
}
