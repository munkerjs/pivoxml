import { notFound, redirect } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { currentTenantId } from "@/lib/tenant";
import { getExportFeed } from "@velocity/db";
import { EXPORT_SOURCES } from "@/lib/exportFeeds/ruleCatalog";
import { ExportDetail } from "./ExportDetail";

export const dynamic = "force-dynamic";

export default async function ExportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const exp = await getExportFeed(tid, id);
  if (!exp) notFound();
  return (
    <div>
      <PageHeader title={exp.name} parent="Dışa Aktar (XML)" parentHref="/tools/export" />
      <ExportDetail exp={exp} sources={EXPORT_SOURCES} />
    </div>
  );
}
