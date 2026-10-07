import { notFound, redirect } from "next/navigation";
import { getChannel } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { OrderDetail } from "./OrderDetail";
import { getOrder } from "../../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string; orderId: string }> }): Promise<{ title: string }> {
  try {
    const { id, orderId } = await params;
    const r = await getOrder(id, Number(orderId));
    const num = r.ok && r.order ? r.order.number : null;
    return { title: num ? `Sipariş #${num}` : "Sipariş" };
  } catch {
    return { title: "Sipariş" };
  }
}

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string; orderId: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id, orderId } = await params;
  const channel = await getChannel(tid, id);
  if (!channel) notFound();
  return <OrderDetail channelId={id} channelName={channel.name} storeUrl={channel.storeUrl} orderId={Number(orderId)} />;
}
