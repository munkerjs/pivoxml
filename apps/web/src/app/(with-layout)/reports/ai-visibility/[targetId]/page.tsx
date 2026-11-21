import { redirect, notFound } from "next/navigation";
import { getVisibilityTarget } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { getTargetDetail, getVisibilitySetup } from "../actions";
import { HowItWorks } from "../HowItWorks";
import { TargetDetail } from "./TargetDetail";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ targetId: string }> }): Promise<{ title: string }> {
  try {
    const tid = await currentTenantId();
    if (!tid) return { title: "AI Görünürlük" };
    const { targetId } = await params;
    const target = await getVisibilityTarget(tid, targetId);
    const name = target?.channelName || target?.domain;
    if (!name) return { title: "AI Görünürlük" };
    return { title: name.length > 60 ? name.slice(0, 60) : name };
  } catch {
    return { title: "AI Görünürlük" };
  }
}

export default async function AiVisibilityDetailPage({ params }: { params: Promise<{ targetId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { targetId } = await params;
  const [data, setup] = await Promise.all([getTargetDetail(targetId), getVisibilitySetup()]);
  if (!data) notFound();

  return (
    <div>
      <PageHeader title={data.target.channelName} parent="AI Görünürlük" parentHref="/reports/ai-visibility" />
      <HowItWorks open={!data.latest.run} />
      <TargetDetail data={data} setup={setup} />
    </div>
  );
}
