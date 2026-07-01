import { notFound, redirect } from "next/navigation";
import { getChannel } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { SiteDetail } from "./SiteDetail";

export const dynamic = "force-dynamic";

export default async function SiteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const channel = await getChannel(tid, id);
  if (!channel) notFound();
  return <SiteDetail channel={{ id: channel.id, name: channel.name, storeUrl: channel.storeUrl, status: channel.status }} />;
}
