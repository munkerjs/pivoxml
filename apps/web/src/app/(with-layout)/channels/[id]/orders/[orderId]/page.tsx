import { notFound, redirect } from "next/navigation";
import { getChannel } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { OrderDetail } from "./OrderDetail";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string; orderId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id, orderId } = await params;
  const channel = await getChannel(tid, id);
  if (!channel) notFound();
  return <OrderDetail channelId={id} channelName={channel.name} orderId={Number(orderId)} />;
}
