import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import PageHeader from "@/components/layout/PageHeader";
import { listCompatGroups } from "@velocity/db";
import { CompatibilityView } from "./CompatibilityView";
export const dynamic = "force-dynamic";
export const metadata = { title: "Uyumlu Ürünler" };

export default async function CompatibilityPage() {
  const gate = await requireModule("msc");
  if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const first = await listCompatGroups(tid, { pageIndex: 0, pageSize: 1 });
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Uyumlu Ürünler" parent="Ürünler" parentHref="/msc" />
      <CompatibilityView initialCounts={first.counts} />
    </div>
  );
}
