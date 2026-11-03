import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateSettings, listAffiliatePlatforms } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { AMAZON_MARKETS, AMAZON_DIRECT_BLOCKED } from "@/lib/affiliate/amazon";
import { TrendsExplorer } from "./TrendsExplorer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Trend Ürün Keşfi" };

export default async function AffiliateTrendsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const [settings, platforms] = tid ? await Promise.all([getAffiliateSettings(tid), listAffiliatePlatforms(tid)]) : [null, []];
  // İstemci amazon.ts'i (cheerio) import etmesin → pazaryeri listesi prop olarak gider.
  const markets = Object.entries(AMAZON_MARKETS).map(([domain, m]) => ({ domain, name: m.name, needsScrapeDo: AMAZON_DIRECT_BLOCKED.has(domain) }));
  // Varsayılan ülke: en çok kullanılan platform (yoksa amazon.com.tr).
  const used = platforms.map((p) => p.domain).find((d) => !!AMAZON_MARKETS[d]);
  return (
    <div>
      <PageHeader title="Trend Ürün Keşfi" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Amazon&apos;un ülke ve kategori bazlı <strong>Çok Satanlar</strong>, <strong>Yükselenler</strong> (son 24 saatte satış sırası en çok
        yükselenler) ve <strong>Yeni Çıkanlar</strong> listelerini getirir; listede öne çıkan kelimeleri özetler, son bir haftada listeye
        yeni girenleri işaretler. Beğendiklerinizi tek tıkla Ürünler&apos;e ekleyin (her ürün ayrı toplanır).
      </p>
      <TrendsExplorer
        markets={markets}
        defaultMarket={used ?? (AMAZON_MARKETS["amazon.com.tr"] ? "amazon.com.tr" : markets[0]?.domain ?? "")}
        hasScrapeDo={!!settings?.hasToken}
        hasTag={!!settings?.amazonTag}
      />
    </div>
  );
}
