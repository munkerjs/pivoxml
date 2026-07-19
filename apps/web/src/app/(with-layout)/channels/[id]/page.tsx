import { notFound, redirect } from "next/navigation";
import { getChannel } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { SiteDetail } from "./SiteDetail";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<{ title: string }> {
  try {
    const tid = await currentTenantId();
    if (!tid) return { title: "Site" };
    const { id } = await params;
    const channel = await getChannel(tid, id);
    const name = channel?.name?.trim();
    if (!name) return { title: "Site" };
    return { title: name.length > 60 ? `${name.slice(0, 60)}…` : name };
  } catch {
    return { title: "Site" };
  }
}

export default async function SiteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const channel = await getChannel(tid, id);
  if (!channel) notFound();
  return <SiteDetail channel={channel} />;
}
