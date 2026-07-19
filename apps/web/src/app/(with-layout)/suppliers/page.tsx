import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SuppliersGrid } from "./SuppliersGrid";
import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Tedarikçiler" };

export default async function SuppliersPage() {
  const gate = await requireModule("suppliers"); if (gate) return gate;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <PageHeader title="Tedarikçiler" parent="Velocity" parentHref="/dashboard" />
        <Button asChild><Link href="/suppliers/new">Yeni Tedarikçi</Link></Button>
      </div>
      <Card><CardContent><SuppliersGrid /></CardContent></Card>
    </div>
  );
}
