import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { listPurchaseSuppliers } from "../../actions";
import CreatePOForm from "./CreatePOForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Yeni Satın Alma Siparişi" };

export default async function NewPurchaseOrderPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const suppliers = await listPurchaseSuppliers();
  return (
    <div className="space-y-6">
      <PageHeader title="Yeni Satın Alma Siparişi" parent="Tedarik Yönetimi" />
      <CreatePOForm suppliers={suppliers} />
    </div>
  );
}
