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
  const markets = Object.entries(AMAZON_MARKETS).map(([domain, m]) => ({ domain, name: m.name, currency: m.currency, needsScrapeDo: AMAZON_DIRECT_BLOCKED.has(domain) }));
  // Varsayılan ülke: en çok kullanılan platform (yoksa amazon.com.tr).
  const used = platforms.map((p) => p.domain).find((d) => !!AMAZON_MARKETS[d]);
  return (
    <div>
      <PageHeader title="Trend Ürün Keşfi" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Bir <strong>arama kelimesiyle</strong> (isteğe bağlı kategori ve Amazon sıralamasıyla, 1–3 sayfa) ya da bir <strong>Amazon kategorisinin</strong>{" "}
        Çok Satanlar / Yükselenler / Yeni Çıkanlar listesiyle popüler ürünleri keşfedin. Sonuçları yorum sayısı, fiyat, puan, “geçen ay satın
        alındı”, rozet, sponsorlu, Prime, marka ve başlık kelimeleriyle süzün; beğendiklerinizi seçip Ürünler&apos;e ekleyin (her ürün ayrı toplanır).
      </p>
      <TrendsExplorer
        markets={markets}
        defaultMarket={used ?? (AMAZON_MARKETS["amazon.com.tr"] ? "amazon.com.tr" : markets[0]?.domain ?? "")}
        hasScrapeDo={!!settings?.hasToken}
        scrapeMode={settings?.scrapeMode ?? "auto"}
        scrapeSuper={!!settings?.scrapeSuper}
        usageCredits={settings?.usageCredits ?? 0}
        hasTag={!!settings?.amazonTag}
      />
    </div>
  );
}
