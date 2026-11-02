import PageHeader from "@/components/layout/PageHeader";
import { listAffiliateProducts } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { AffiliateProductsManager } from "./AffiliateProductsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Ürünler" };

export default async function AffiliateProductsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const rows = tid ? await listAffiliateProducts(tid) : [];
  return (
    <div>
      <PageHeader title="Ürünler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Amazon ürün linkini ekleyin; başlık, fiyat, puan, görseller, videolar, özellikler, teknik bilgiler ve sayfadaki müşteri
        yorumları otomatik toplanır. Kategori ve marka Amazon&apos;daki bilgiden oluşturulur, sonradan değiştirebilirsiniz.
        Toplanan yorum ve görseller sonraki adımda içerik (yazı, video, YouTube) üretiminde kullanılacak.
      </p>
      <AffiliateProductsManager initialRows={rows} />
    </div>
  );
}
