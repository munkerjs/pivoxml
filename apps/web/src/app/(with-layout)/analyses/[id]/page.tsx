import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAnalysisDetailById } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AnalysisDetail } from "../AnalysisDetail";

export const dynamic = "force-dynamic";

export default async function AnalysisDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const row = await getAnalysisDetailById(tid, id);
  if (!row) notFound();

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <Button asChild variant="outline" size="sm">
          <Link href="/analyses"><ArrowLeft className="size-4" /> Analizlere Dön</Link>
        </Button>
      </div>
      <PageHeader title={row.productName || "Ürün Analizi"} parent="Ürün Analizleri" parentHref="/analyses" />
      <Card className="mt-4"><CardContent className="pt-6"><AnalysisDetail row={row} /></CardContent></Card>
    </div>
  );
}
