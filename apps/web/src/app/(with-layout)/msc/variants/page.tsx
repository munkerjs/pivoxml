import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import PageHeader from "@/components/layout/PageHeader";
import { VariantsView } from "./VariantsView";
export const dynamic = "force-dynamic";
export const metadata = { title: "Ürün Varyantları" };

export default async function VariantsPage() {
  const gate = await requireModule("msc");
  if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Ürün Varyantları" parent="Ürünler" parentHref="/msc" />
      <VariantsView />
    </div>
  );
}
