import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { listSalesChannels } from "./actions";
import SalesReportClient from "./SalesReportClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Satış Analizi" };

export default async function SalesReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const channels = await listSalesChannels();
  return (
    <div className="space-y-6">
      <PageHeader title="Satış Analizi" parent="Raporlar" />
      <SalesReportClient channels={channels} />
    </div>
  );
}
