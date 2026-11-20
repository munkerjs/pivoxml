import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { NameCaseReview } from "./NameCaseReview";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ad Yazım Önerileri" };

export default async function NameCasePage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Ad Yazım Önerileri" parent="Ürünler" parentHref="/msc" />
      <NameCaseReview />
    </div>
  );
}
