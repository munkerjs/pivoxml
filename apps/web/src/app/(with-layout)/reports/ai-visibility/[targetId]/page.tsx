import { redirect, notFound } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { getTargetDetail } from "../actions";
import { TargetDetail } from "./TargetDetail";

export const dynamic = "force-dynamic";

export default async function AiVisibilityDetailPage({ params }: { params: Promise<{ targetId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { targetId } = await params;
  const data = await getTargetDetail(targetId);
  if (!data) notFound();

  return (
    <div>
      <PageHeader title={data.target.channelName} parent="AI Görünürlük" parentHref="/reports/ai-visibility" />
      <TargetDetail data={data} />
    </div>
  );
}
