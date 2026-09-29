import { redirect } from "next/navigation";
import { listSyncMonitorSites } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import Monitor from "./Monitor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Senkronizasyon Takibi" };

export default async function SynchronizationPage() {
  const gate = await requireModule("msc");
  if (gate) return gate;
  const tenantId = await currentTenantId();
  if (!tenantId) redirect("/login");
  const sites = await listSyncMonitorSites(tenantId);
  return <div className="min-w-0 space-y-4">
    <PageHeader title="Senkronizasyon Takibi" parent="Kontrol Paneli" />
    <Monitor sites={sites} />
  </div>;
}
