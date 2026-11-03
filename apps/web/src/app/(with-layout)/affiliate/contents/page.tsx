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
        Ürünlerin AI özeti, seçili müşteri yorumları, özellikleri ve teknik bilgilerinden yapay zekâyla <strong>özgün</strong> içerik
        üretin: <strong>tekli inceleme</strong> (ürün sayfası: karar, kimler için, artı/eksi, detaylı inceleme, SSS),
        <strong> karşılaştırma</strong>, <strong>“en iyi X” listesi</strong>, <strong>satın alma rehberi</strong> (sitede WordPress yazısı;
        ürün kutuları ve karşılaştırma tablosu PivoAffiliate kısa kodlarıyla) ve <strong>YouTube senaryosu</strong>. Metinler platformdan
        birebir alınmaz; fiyat, indirim ve doğrulanamaz iddia içermez (ortaklık programı kuralları).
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
