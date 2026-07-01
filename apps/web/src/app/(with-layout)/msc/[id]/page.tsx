import { notFound, redirect } from "next/navigation";
import { getMasterStockCard, listChannelsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { MscEditForm } from "./MscEditForm";

export const dynamic = "force-dynamic";

export default async function MscDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const msc = await getMasterStockCard(tid, id);
  if (!msc) notFound();
  const { rows: channels } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100 });

  return <MscEditForm msc={msc} channels={channels.map((c) => ({ id: c.id, name: c.name, storeUrl: c.storeUrl, status: c.status }))} />;
}
