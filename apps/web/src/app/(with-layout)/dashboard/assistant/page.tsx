import { redirect } from "next/navigation";
import { getActiveAiConfigForTenant } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import { listAssistantConversations } from "./actions";
import AssistantChat from "./AssistantChat";

export const dynamic = "force-dynamic";
export const maxDuration = 360;
export const metadata = { title: "Pivo Asistan" };

export default async function AssistantPage() {
  const gate = await requireModule("msc");
  if (gate) return gate;
  const [tenantId, userId] = await Promise.all([
    currentTenantId(),
    currentUserId(),
  ]);
  if (!tenantId || !userId) redirect("/login");
  const [config, conversations] = await Promise.all([
    getActiveAiConfigForTenant(tenantId),
    listAssistantConversations(),
  ]);
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Pivo Asistan" parent="Kontrol Paneli" />
      <AssistantChat
        initialConversations={conversations}
        configured={!!config}
      />
    </div>
  );
}
