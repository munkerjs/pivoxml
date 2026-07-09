import { notFound, redirect } from "next/navigation";
import { getPurchaseOrder, getGoodsReceipts, getPurchasingSettings } from "@velocity/db";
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
  const [receiptsRaw, settings] = await Promise.all([getGoodsReceipts(tid, id), getPurchasingSettings(tid)]);
  const receipts = receiptsRaw.map((r) => ({ ...r, receivedAt: r.receivedAt.toISOString() }));
  return (
    <div className="space-y-6">
      <PageHeader title={`Sipariş ${po.code}`} parent="Tedarik Yönetimi" />
      <PODetail po={po} receipts={receipts} approvalThreshold={settings.approvalThreshold} />
    </div>
  );
}
