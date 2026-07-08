import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { purchasingStats } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import OrdersClient from "./OrdersClient";

export const dynamic = "force-dynamic";

export default async function PurchaseOrdersPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const stats = await purchasingStats(tid);
  return (
    <div className="space-y-6">
      <PageHeader title="Satın Alma Siparişleri" parent="Tedarik Yönetimi" />
      <OrdersClient stats={stats} />
    </div>
  );
}
