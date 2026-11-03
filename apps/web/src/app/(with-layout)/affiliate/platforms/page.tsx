import PageHeader from "@/components/layout/PageHeader";
import { listAffiliatePlatforms, getAffiliateSettings } from "@velocity/db";
import { requireModule } from "@/lib/moduleGate";
import { currentTenantId } from "@/lib/tenant";
import { AffiliatePlatformsManager } from "./AffiliatePlatformsManager";
import { AffiliateSettingsCard } from "./AffiliateSettingsCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiliate Platformlar" };

export default async function AffiliatePlatformsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  const tid = await currentTenantId();
  const [rows, settings] = tid ? await Promise.all([listAffiliatePlatforms(tid), getAffiliateSettings(tid)]) : [[], null];
  return (
    <div>
      <PageHeader title="Platformlar" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Önce Amazon Ortaklık kimliğinizi kaydedin; sitelerdeki “Amazon&apos;dan satın al” bağlantıları bu kimlikle oluşur. Etsy ve eBay
        ürünleri için ilgili kartta resmi API anahtarlarınızı ve ortaklık kimliklerinizi (Etsy için Awin, eBay için Partner Network) girin.
        Tablodaki platformlar, ürün eklediğiniz pazaryerleridir (ilk üründe otomatik açılır); bir Amazon ülkesi için farklı kimliğiniz varsa oraya girin.
      </p>
      {settings && <AffiliateSettingsCard initial={settings} />}
      <AffiliatePlatformsManager initialRows={rows} />
    </div>
  );
}
