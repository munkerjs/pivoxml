import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { currentTenantId } from "@/lib/tenant";
import { listPlatformFeeds, listWooChannelOptions } from "@velocity/db";
import { PlatformFeedsClient, type FeedListItem } from "./PlatformFeedsClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Platform Feedleri" };

export default async function PlatformFeedsPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { site } = await searchParams;
  const [feeds, sites] = await Promise.all([listPlatformFeeds(tid), listWooChannelOptions(tid)]);
  const rows: FeedListItem[] = feeds.map((f) => ({
    id: f.id, channelId: f.channelId, channelName: f.channelName, name: f.name, platform: f.platform, token: f.token, enabled: f.enabled,
    generatedAt: f.generatedAt?.toISOString() ?? null, error: f.error, items: Number((f.stats as { items?: number }).items ?? 0), bytes: f.bytes,
  }));
  return (
    <div>
      <PageHeader title="Platform Feedleri" parent="Araçlar" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sitelerinizin ürünlerinden Google Merchant, Meta ve Akakçe için XML feed'leri pivoxml sunucusunda üretilir. Hosting'e yük binmez, üretim yarıda kesilmez.
        Sitedeki tüm ürünler kaynaktır (pivoxml'de olmayanlar dahil). Her feed'in kendi filtreleri, kuralları ve ayarları vardır.
        Fiyat, stok ya da ürün değişince feed 1-2 dakika içinde güncellenir.
      </p>
      <Card><CardContent className="pt-6">
        <PlatformFeedsClient feeds={rows} sites={sites} initialSite={site ?? ""} />
      </CardContent></Card>
    </div>
  );
}
