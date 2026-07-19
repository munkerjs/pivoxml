import PageHeader from "@/components/layout/PageHeader";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import { AiCostReport } from "../ai/AiCostReport";

export const dynamic = "force-dynamic";

export const metadata = { title: "AI Raporu" };

export default async function AiReportPage() {
  await requirePlatformAdmin();
  return (
    <div>
      <PageHeader title="AI Raporu" parent="Yönetim" parentHref="/admin" />
      <p className="mb-4 text-sm text-muted-foreground">
        Müşteri bazında AI harcaması, model maliyetleri ve tüm istek logları (kim, hangi özellikle ne üretti, kaça mal oldu).
      </p>
      <AiCostReport />
    </div>
  );
}
