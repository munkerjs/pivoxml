import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { getAffiliateListFacets } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { ContentsManager } from "./ContentsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate İçerikler" };

export default async function AffiliateContentsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const facets = tid ? await getAffiliateListFacets(tid) : null;
  return (
    <div>
      <PageHeader title="İçerikler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Tüm içerik ve video üretimi <strong>buradan</strong> yapılır (“Yeni Üret”). Ana çıktı sitede yayınlanan <strong>blog yazısıdır</strong>:
        tekli inceleme, karşılaştırma, X vs Y, “en iyi X” listesi, alternatifleri, satın alma rehberi, nasıl yapılır ve SSS yazısı — kelime
        sayısından SEO&apos;ya kadar ayrıntılı ayarlarla. İsteğe bağlı olarak yazının altına <strong>AI video</strong> gömülür ve
        <strong> YouTube senaryosu</strong> eklenir. Ürünün sitedeki inceleme sayfası için “Ürün sayfası içeriği” de üretilebilir.
        Metinler platformdan birebir alınmaz; fiyat, indirim ve doğrulanamaz iddia içermez (ortaklık programı kuralları).
      </p>
      {facets && facets.sites.length > 0 && (
        <p className="mb-3 text-xs text-muted-foreground">
          Ürün bir siteye gönderilirken o sitenin dilindeki inceleme kullanılır. Site dili ve takip kimlikleri:{" "}
          <Link href="/affiliate/sites" className="font-medium text-foreground underline underline-offset-2">Affiliate Marketing &gt; Siteler</Link>.
        </p>
      )}
      {facets && <ContentsManager facets={facets} />}
    </div>
  );
}
