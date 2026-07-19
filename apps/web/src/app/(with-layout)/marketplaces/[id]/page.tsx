import { notFound, redirect } from "next/navigation";
import { getChannel, isMarketplaceType } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { MarketplaceDetail } from "./MarketplaceDetail";
import { HepsiburadaDetail } from "./HepsiburadaDetail";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<{ title: string }> {
  try {
    const { id } = await params;
    const tid = await currentTenantId();
    if (!tid) return { title: "Pazaryeri" };
    const ch = await getChannel(tid, id);
    const name = ch?.name?.trim();
    if (!name) return { title: "Pazaryeri" };
    return { title: name.length > 60 ? name.slice(0, 60) : name };
  } catch {
    return { title: "Pazaryeri" };
  }
}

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
