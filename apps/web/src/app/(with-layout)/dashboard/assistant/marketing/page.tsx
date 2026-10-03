import { redirect } from "next/navigation";
import {
  getTenantAiSettings,
  listAiModels,
  listChannelsPage,
} from "@velocity/db";
import { availableAssistantModels } from "@/lib/assistant/model-options";
import PageHeader from "@/components/layout/PageHeader";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import GrowthDashboard from "./GrowthDashboard";

export const dynamic = "force-dynamic";
export const maxDuration = 360;
export const metadata = { title: "Pivo Pazarlama Asistanı" };

export default async function MarketingAssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ siteId?: string }>;
}) {
  const { siteId } = await searchParams;
  const gate = await requireModule("msc");
  if (gate) return gate;
  const tenantId = await currentTenantId();
  if (!tenantId) redirect("/login");
  const [settings, catalog, channels] = await Promise.all([
    getTenantAiSettings(tenantId),
    listAiModels(),
    listChannelsPage(tenantId, {
      pageIndex: 0,
      pageSize: 1000,
      kind: "site",
      sort: { id: "name", desc: false },
    }),
  ]);
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Pivo Pazarlama Asistanı" parent="Pivo Asistan" />
      <GrowthDashboard
        initialChannelId={siteId}
        channels={channels.rows
          .filter(c => c.status && c.type === "woocommerce")
          .map(c => ({ id: c.id, name: c.name }))}
        models={availableAssistantModels(catalog, settings)}
      />
    </div>
  );
}
