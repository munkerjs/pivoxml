import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { purchasingStats, listSupplierBalances } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import OrdersClient from "./OrdersClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Satın Alma Siparişleri" };

export default async function PurchaseOrdersPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [stats, balances] = await Promise.all([purchasingStats(tid), listSupplierBalances(tid)]);
  return (
    <div className="space-y-6">
      <PageHeader title="Satın Alma Siparişleri" parent="Tedarik Yönetimi" />
      <OrdersClient stats={stats} balances={balances} />
    </div>
  );
}
