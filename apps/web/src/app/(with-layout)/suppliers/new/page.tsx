import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { SupplierForm } from "../SupplierForm";

export const metadata = { title: "Yeni Tedarikçi" };

export default function NewSupplierPage() {
  return (
    <div>
      <PageHeader title="Yeni Tedarikçi" parent="Tedarikçiler" parentHref="/suppliers" />
      <Card><CardContent><SupplierForm /></CardContent></Card>
    </div>
  );
}
