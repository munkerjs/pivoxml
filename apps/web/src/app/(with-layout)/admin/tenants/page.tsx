import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";

export default function AdminTenantsPage() {
  return (
    <div>
      <PageHeader title="Müşteriler" parent="Yönetim" parentHref="/admin" />
      <Card>
        <CardContent className="py-10 text-center text-muted-foreground">
          Platform genelindeki müşterilerin (işletmelerin) yönetimi — yakında.
        </CardContent>
      </Card>
    </div>
  );
}
