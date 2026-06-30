import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FeedsGrid } from "./FeedsGrid";

export default function FeedsPage() {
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
