import { notFound, redirect } from "next/navigation";
import { getPurchaseOrder, getGoodsReceipts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import PODetail from "./PODetail";

export const dynamic = "force-dynamic";

export default async function PurchaseOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const po = await getPurchaseOrder(tid, id);
  if (!po) notFound();
  const receipts = (await getGoodsReceipts(tid, id)).map((r) => ({ ...r, receivedAt: r.receivedAt.toISOString() }));
  return (
    <div className="space-y-6">
      <PageHeader title={`Sipariş ${po.code}`} parent="Tedarik Yönetimi" />
      <PODetail po={po} receipts={receipts} />
    </div>
  );
}
