import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { OverviewClient } from "./OverviewClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "SEO Gösterge Paneli" };

export default async function SeoOverviewPage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="SEO Gösterge Paneli" parent="SEO" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sitenin Google&apos;daki gidişatı tek ekranda: son 28 günü önceki 28 günle karşılaştırır, haftalık eğilimleri, içerik ilerlemesini ve
        otopilotların ne yaptığını gösterir. Yaptığınız iyileştirmelerin Google&apos;a yansıması genelde 1–4 hafta sürer.
      </p>
      <OverviewClient />
    </div>
  );
}
