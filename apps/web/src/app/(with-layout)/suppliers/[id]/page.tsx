import { notFound, redirect } from "next/navigation";
import { getSupplier } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { SupplierForm } from "../SupplierForm";

export default async function EditSupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const tenantId = await currentTenantId();
  if (!tenantId) redirect("/login");
  const { id } = await params;
  const supplier = await getSupplier(tenantId, id);
  if (!supplier) notFound();
  return (
    <div>
      <PageHeader title="Tedarikçiyi Düzenle" parent="Tedarikçiler" parentHref="/suppliers" />
      <Card><CardContent><SupplierForm supplier={supplier} /></CardContent></Card>
    </div>
  );
}
