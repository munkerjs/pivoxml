import { notFound } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { getAutopilot, getChannel, listAutopilotItemsForView, listRecentAutopilotRuns, countAutopilotItems, autopilotMonthUsage, countAutopilotPublishedSince, listSocialAccounts } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { dailyProductCap, istanbulDayStart, istanbulMonthStart, normalizeAutopilotSettings, type AutopilotPlan } from "@/lib/affiliate/autopilot";
import { AutopilotDetail } from "./AutopilotDetail";
import { loadWorkerView } from "../shared";

export const dynamic = "force-dynamic";
export const metadata = { title: "Otopilot Detayı" };

export default async function AutopilotDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const { id } = await params;
  const tid = await currentTenantId();
  if (!tid) return null;
  const ap = await getAutopilot(tid, id);
  if (!ap) notFound();
  const now = new Date();
  const settings = normalizeAutopilotSettings(ap.settings);
  const [channel, items, runs, counts, usage, publishedToday, worker, accounts] = await Promise.all([
    getChannel(tid, ap.channelId), listAutopilotItemsForView(tid, id), listRecentAutopilotRuns(tid, id), countAutopilotItems(tid, id),
    autopilotMonthUsage(tid, id, istanbulMonthStart(now)), countAutopilotPublishedSince(tid, id, istanbulDayStart(now)), loadWorkerView(tid), listSocialAccounts(tid),
  ]);
  const events = runs.flatMap((r) => [...r.events].reverse()).slice(0, 300);
  const running = worker.active.includes(id);
  return (
    <div>
      <PageHeader title={`${channel?.name ?? "Site"} — ${ap.topic}`} parent="Otopilot" parentHref="/affiliate/autopilot" />
      <AutopilotDetail
        ap={ap} settings={settings} plan={ap.plan as unknown as AutopilotPlan | null} items={items} events={events} counts={counts} usage={usage}
        accounts={accounts.filter((a) => a.platform === "pinterest").map((a) => ({ id: a.id, name: a.name }))} publishedToday={publishedToday} cap={dailyProductCap(settings, new Date(ap.startedAt), now)} running={running}
      />
    </div>
  );
}
