import { redirect } from "next/navigation";
import { countUnanalyzedPoolProducts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { AiAnalysisClient } from "./AiAnalysisClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Analizi" };

export default async function AiAnalysisPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const count = await countUnanalyzedPoolProducts(tid, {});
  return (
    <div>
      <PageHeader title="AI Analizi" parent="Ürünler" />
      <p className="mb-4 text-sm text-muted-foreground">AI, havuzdaki ürünleri Satılabilir / Kararsız / Tavsiye etmiyorum diye analiz eder; sonuçları filtreleyip toplu seçerek tek tuşla siteye kur.</p>
      <AiAnalysisClient initialCount={count} />
    </div>
  );
}
