import PageHeader from "@/components/layout/PageHeader";
import { getAuthorizations } from "./actions";
import { AuthorizedSellerManager } from "./AuthorizedSellerManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Yetkili Satıcı" };

export default async function AuthorizedSellerPage() {
  const data = await getAuthorizations();
  return (
    <div>
      <PageHeader title="Yetkili Satıcı" parent="Araçlar" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Yetkili satıcı/bayi olduğun <strong>markaları</strong> beyan et ve varsa <strong>yetki belgeni</strong> (PDF/görsel) yükle.
        O markanın ürünlerinin detay sayfasında, sitelerinde <strong>&quot;Yetkili Satıcı&quot;</strong> kartı gösterilir; belge yüklüysen
        müşteri karta tıklayınca belgeyi görüntüleyebilir. Kartın hangi sitede görüneceğini her sitenin <strong>Tasarım</strong> sekmesinden ayarlarsın.
      </p>
      <AuthorizedSellerManager
        initialRows={data.rows ?? []}
        brands={data.brands ?? []}
        siteCount={data.siteCount ?? 0}
      />
    </div>
  );
}
