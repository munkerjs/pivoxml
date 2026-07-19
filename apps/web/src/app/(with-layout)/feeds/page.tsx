import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FeedsGrid } from "./FeedsGrid";
import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Tedarikçi Feedleri" };

export default async function FeedsPage() {
  const gate = await requireModule("imports"); if (gate) return gate;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <PageHeader title="Tedarikçi Feedleri" parent="Velocity" parentHref="/dashboard" />
        <Button asChild><Link href="/feeds/new">Yeni Feed</Link></Button>
      </div>
      <Card><CardContent><FeedsGrid /></CardContent></Card>
    </div>
  );
}
