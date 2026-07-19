import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { PoolClient } from "./ReviewClient";

export const metadata = { title: "Dükkân Ürünleri" };

export default function ShopProductsPoolPage() {
  return (
    <div>
      <div className="mb-4">
        <PageHeader title="Dükkân Ürünleri" parent="Tedarikçiler" parentHref="/suppliers" />
      </div>
      <Card><CardContent><PoolClient /></CardContent></Card>
    </div>
  );
}
