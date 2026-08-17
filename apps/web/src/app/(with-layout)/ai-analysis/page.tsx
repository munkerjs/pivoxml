import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { AiAnalysisClient } from "./AiAnalysisClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Analizi" };

export default async function AiAnalysisPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  return (
    <div>
      <PageHeader title="AI Analizi" parent="Ürünler" />
      <p className="mb-4 text-sm text-muted-foreground">Havuzdaki ürünleri filtrele, seç ve tek tuşla siteye kur — kategori ağacı otomatik oluşur (mevcuda uyanı ekler, gerekirse genişletir), marka + vergi otomatik atanır.</p>
      <AiAnalysisClient />
    </div>
  );
}
