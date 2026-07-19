import { notFound, redirect } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { currentTenantId } from "@/lib/tenant";
import { getExportFeed } from "@velocity/db";
import { EXPORT_SOURCES } from "@/lib/exportFeeds/ruleCatalog";
import { ExportDetail } from "./ExportDetail";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<{ title: string }> {
  try {
    const tid = await currentTenantId();
    if (!tid) return { title: "Dışa Aktar" };
    const { id } = await params;
    const exp = await getExportFeed(tid, id);
    const name = exp?.name?.trim();
    if (!name) return { title: "Dışa Aktar" };
    return { title: name.length > 60 ? `${name.slice(0, 60)}…` : name };
  } catch {
    return { title: "Dışa Aktar" };
  }
}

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
