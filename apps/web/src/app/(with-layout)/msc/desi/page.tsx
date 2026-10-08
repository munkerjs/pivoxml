import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { getDesiPageData } from "./actions";
import { DesiAnalysis } from "./DesiAnalysis";

export const dynamic = "force-dynamic";
export const metadata = { title: "Desi Analizi" };

export default async function DesiAnalysisPage() {
  const gate = await requireModule("msc");
  if (gate) return gate;
  const data = await getDesiPageData();
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Desi Analizi" parent="Ürünler" parentHref="/msc/sold" />
      <DesiAnalysis initial={data} />
    </div>
  );
}
