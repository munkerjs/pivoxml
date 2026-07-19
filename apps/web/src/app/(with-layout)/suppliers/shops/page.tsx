import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ShopsClient } from "./ShopsClient";

export const metadata = { title: "Dükkânlar (Tedarikçi Portalı)" };

export default function ShopsPage() {
  return (
    <div>
      <div className="mb-4">
        <PageHeader title="Dükkânlar (Tedarikçi Portalı)" parent="Tedarikçiler" parentHref="/suppliers" />
      </div>
      <Card><CardContent><ShopsClient /></CardContent></Card>
    </div>
  );
}
