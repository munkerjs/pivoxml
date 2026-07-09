import { notFound, redirect } from "next/navigation";
import { getChannel, isMarketplaceType } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { MarketplaceDetail } from "./MarketplaceDetail";
import { HepsiburadaDetail } from "./HepsiburadaDetail";

export const dynamic = "force-dynamic";

export default async function MarketplaceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const ch = await getChannel(tid, id);
  if (!ch || !isMarketplaceType(ch.type)) notFound();
  const view = { id: ch.id, name: ch.name, type: ch.type, sellerId: ch.sellerId, testMode: ch.testMode, status: ch.status, hasSecret: ch.hasConsumerSecret, apiKey: ch.consumerKey };
  // Hepsiburada'nın API yapısı Trendyol'dan köklü farklı → kendi detay sayfası.
  if (ch.type === "hepsiburada") return <HepsiburadaDetail channel={view} />;
  return <MarketplaceDetail channel={view} />;
}
