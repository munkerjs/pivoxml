import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import PageHeader from "@/components/layout/PageHeader";
import { getExcelDashboard } from "./actions";
import ExcelManagement from "./ExcelManagement";
import type { ExcelDashboard } from "./ui-types";
export const dynamic = "force-dynamic";
export const metadata = { title: "Excel Yönetimi" };
export default async function ExcelPage({
  searchParams,
}: {
  searchParams: Promise<{ mscId?: string }>;
}) {
  const gate = await requireModule("msc");
  if (gate) return gate;
  if (!(await currentTenantId())) redirect("/login");
  const { mscId } = await searchParams;
  const data = await getExcelDashboard(mscId);
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Excel Yönetimi" parent="Ürünler" parentHref="/msc" />
      <ExcelManagement
        key={mscId || "all"}
        initialData={data as unknown as ExcelDashboard}
        mscId={mscId}
      />
    </div>
  );
}
