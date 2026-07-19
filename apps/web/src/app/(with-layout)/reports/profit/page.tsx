import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import ProfitReportClient from "./ProfitReportClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Kârlılık" };

export default async function ProfitReportPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  return (
    <div className="space-y-6">
      <PageHeader title="Kârlılık" parent="Raporlar" />
      <ProfitReportClient />
    </div>
  );
}
