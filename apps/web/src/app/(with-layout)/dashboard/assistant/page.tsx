import Link from "next/link";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { getTenantAiSettings, listAiModels } from "@velocity/db";
import { availableAssistantModels } from "@/lib/assistant/model-options";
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
  const [settings, catalog, conversations] = await Promise.all([
    getTenantAiSettings(tenantId),
    listAiModels(),
    listAssistantConversations(),
  ]);
  const models = availableAssistantModels(catalog, settings);
  return (
    <div className="min-w-0 space-y-3">
      {/* Pazarlama Asistanı başlığın yanında: ayrı satır sohbet alanını aşağı itiyordu. */}
      <div className="flex flex-wrap items-start gap-3 [&>div]:mb-0">
        <PageHeader title="Pivo Asistan" parent="Kontrol Paneli" />
        <Button asChild variant="outline" size="sm" className="mt-0.5">
          <Link href="/dashboard/assistant/marketing">Pazarlama Asistanı</Link>
        </Button>
      </div>
      <AssistantChat
        initialConversations={conversations}
        models={models}
        defaultModelId={settings.activeAiModelId}
      />
    </div>
  );
}
