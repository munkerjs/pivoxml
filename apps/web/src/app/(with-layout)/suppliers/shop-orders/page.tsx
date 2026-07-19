import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ShopOrdersClient } from "./ShopOrdersClient";

export const metadata = { title: "Dükkân Siparişleri" };

export default function ShopOrdersPage() {
  return (
    <div>
      <div className="mb-4">
        <PageHeader title="Dükkân Siparişleri" parent="Tedarikçiler" parentHref="/suppliers" />
      </div>
      <Card><CardContent><ShopOrdersClient /></CardContent></Card>
    </div>
  );
}
