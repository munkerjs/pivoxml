import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { NextStepCard } from "../NextStepCard";

export const metadata = { title: "Affiliate Yayınlar" };

export default async function AffiliatePublicationsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Yayınlar" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <NextStepCard items={[
        "WordPress (WooCommerce) sitelerine “Harici / Affiliate ürün” olarak yayın: ürün linki takip etiketli Amazon bağlantısı, buton metni ayarlanabilir.",
        "İçeriklerin yazı olarak siteye, videoların YouTube kanalına gönderilmesi.",
        "Shopify desteği WordPress tamamlandıktan sonra eklenecek.",
      ]} />
    </div>
  );
}
