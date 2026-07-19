import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { DiscoverListingsClient } from "./DiscoverListingsClient";

export const metadata = { title: "Keşfet (Kendi Ürünlerim)" };

export default function DiscoverListingsPage() {
  return (
    <div>
      <div className="mb-4">
        <PageHeader title="Keşfet (Kendi Ürünlerim)" parent="Tedarikçiler" parentHref="/suppliers" />
      </div>
      <Card><CardContent><DiscoverListingsClient /></CardContent></Card>
    </div>
  );
}
