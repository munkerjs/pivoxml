import PageHeader from "@/components/layout/PageHeader";
import { listAffiliatePublications, listAffiliateProducts, listChannelsPage } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { PublicationsManager } from "./PublicationsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Yayınlar" };

export default async function AffiliatePublicationsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const [pubs, products, channels] = tid
    ? await Promise.all([listAffiliatePublications(tid), listAffiliateProducts(tid), listChannelsPage(tid, { pageIndex: 0, pageSize: 500, kind: "site", purpose: "affiliate" })])
    : [[], [], { rows: [] }];
  const sites = channels.rows.filter((c) => c.type === "woocommerce").map((c) => ({ id: c.id, name: c.name, storeUrl: c.storeUrl }));
  return (
    <div>
      <PageHeader title="Yayınlar" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Affiliate ürünleri WordPress (WooCommerce) sitelerinize <strong>harici ürün</strong> olarak gönderin: ürün sayfasındaki
        “Amazon&apos;dan satın al” butonu Amazon Ortaklık kimliğinizle Amazon&apos;a gider; fiyat gösterilmez. Görseller, kategori,
        marka, teknik özellikler ve videolar gönderilir; inceleme yazısı ve artı/eksi gibi içerikler “İçerikler” adımında üretilince
        aynı yoldan güncellenir. En iyi görünüm için sitede PivoAffiliate teması kullanın.
      </p>
      <PublicationsManager
        initialRows={pubs}
        sites={sites}
        products={products.filter((p) => !p.primaryId).map((p) => ({ id: p.id, title: p.title, image: p.image, externalId: p.externalId, categoryName: p.categoryName, brandName: p.brandName, status: p.status, ready: !!p.title }))}
      />
    </div>
  );
}
