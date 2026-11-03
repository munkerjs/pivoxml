import PageHeader from "@/components/layout/PageHeader";
import { listAffiliateProducts, listAffiliateContentIndex, listChannelsPage } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { marketplaceLang } from "@/lib/affiliate/content";
import { ContentsManager } from "./ContentsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate İçerikler" };

export default async function AffiliateContentsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const [products, index, channels] = tid
    ? await Promise.all([listAffiliateProducts(tid), listAffiliateContentIndex(tid), listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site", purpose: "affiliate" })])
    : [[], [], { rows: [] }];
  const sites = channels.rows.filter((c) => c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name, lang: c.settings?.affiliate?.lang ?? "", tags: c.settings?.affiliate?.tags ?? {} }));
  return (
    <div>
      <PageHeader title="İçerikler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Ürünün Amazon AI özeti, seçili müşteri yorumları, özellikleri ve teknik bilgilerinden yapay zekâyla <strong>özgün</strong> içerik
        üretin. <strong>Site içeriği</strong>: ürün adı, SEO başlık/açıklama, karar özeti, kimler için, öne çıkanlar, artı/eksi, A&apos;dan Z&apos;ye
        inceleme ve SSS — siteye gönderilince ürün sayfası bunlarla dolar. <strong>YouTube paketi</strong>: başlık, açıklama (ortaklık
        bildirimi + link), etiketler, bölümler ve seslendirme senaryosu. Metinler Amazon&apos;dan birebir alınmaz; fiyat, indirim ve
        doğrulanamaz iddia içermez (Amazon Ortaklık kuralları).
      </p>
      <ContentsManager
        products={products.filter((p) => !!p.title && !p.primaryId).map((p) => ({ id: p.id, title: p.title, image: p.image, externalId: p.externalId, categoryName: p.categoryName, brandName: p.brandName, defaultLang: marketplaceLang(p.marketplace), hasInsights: p.hasInsights, savedReviews: p.savedReviews }))}
        index={index.map((i) => ({ productId: i.productId, lang: i.lang, kind: i.kind, edited: i.edited }))}
        sites={sites}
      />
    </div>
  );
}
