import PageHeader from "@/components/layout/PageHeader";
import { listAffiliatePlatforms } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { AffiliatePlatformsManager } from "./AffiliatePlatformsManager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Platformlar" };

export default async function AffiliatePlatformsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const rows = tid ? await listAffiliatePlatforms(tid) : [];
  return (
    <div>
      <PageHeader title="Platformlar" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Ürünlerin yönlendirildiği alışveriş platformları ve affiliate takip etiketleriniz. Amazon Ortaklık Programı&apos;ndaki
        takip kimliğinizi (ör. <span className="font-mono">magazam-21</span>) girin; sitelerdeki “Amazon&apos;da gör” bağlantıları bu etiketle oluşturulur.
        Yeni bir Amazon ülkesinden ilk ürünü eklediğinizde platform otomatik açılır, etiketini buradan tamamlarsınız.
      </p>
      <AffiliatePlatformsManager initialRows={rows} />
    </div>
  );
}
