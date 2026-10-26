import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { requireModule } from "@/lib/moduleGate";
import PageHeader from "@/components/layout/PageHeader";
import { competitionSummary, listCompetitionGroupsPage, getCompetitionSettings } from "@velocity/db";
import { readCompetitionProgress } from "@/lib/competition/queue";
import { CompetitionView } from "./CompetitionView";
import { CompetitionFeatureTip } from "./FeatureTip";
export const dynamic = "force-dynamic";
export const metadata = { title: "Rekabet Analizi" };

export default async function CompetitionPage({ searchParams }: { searchParams: Promise<{ view?: string; mode?: string }> }) {
  const { view, mode } = await searchParams;
  const gate = await requireModule("msc");
  if (gate) return gate;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [summary, first, progress, settings] = await Promise.all([
    competitionSummary(tid), listCompetitionGroupsPage(tid, { pageIndex: 0, pageSize: 10 }, {}), readCompetitionProgress(tid), getCompetitionSettings(tid),
  ]);
  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="Rekabet Analizi" titleExtra={<CompetitionFeatureTip />} parent="Ürünler" parentHref="/msc" />
      <CompetitionView summary={summary} initial={first} initialProgress={progress} initialSettings={{ nightly: settings.nightly, nightlyHour: settings.nightlyHour, autoIncremental: settings.autoIncremental }} initialView={view === "pending" ? "pending" : "groups"} initialMode={mode === "ai_yes" || mode === "ai_no" ? mode : "pending"} />
    </div>
  );
}
