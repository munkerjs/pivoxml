import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { seoInitialData } from "./actions";
import SeoEditor from "./SeoEditor";
export const dynamic = "force-dynamic";
export const metadata = { title: "Toplu SEO Editörü" };
export default async function SeoEditorPage() {
  const gate = await requireModule("msc");
  if (gate) return gate;
  const aiGate = await requireModule("ai_integrations");
  if (aiGate) return aiGate;
  return (
    <div>
      <PageHeader title="Toplu SEO Editörü" parent="Pazarlama" />
      <SeoEditor initial={await seoInitialData()} />
    </div>
  );
}
