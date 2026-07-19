import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { TenantsGrid } from "./TenantsGrid";

export const metadata = { title: "Müşteriler" };

export default function AdminTenantsPage() {
  return (
    <div>
      <PageHeader title="Müşteriler" parent="Yönetim" parentHref="/admin" />
      <Card><CardContent><TenantsGrid /></CardContent></Card>
    </div>
  );
}
