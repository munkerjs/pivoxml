import PageHeader from "@/components/layout/PageHeader";
import { listMscCategoryCounts } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { cachedMscFacets } from "@/lib/msc/facetsCache";
import { getCustomerTiers } from "../actions";
import { TiersEditor } from "./TiersEditor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Müşteri Tipleri" };

export default async function CustomerTiersPage() {
  const tid = await currentTenantId();
  const [cfg, facets, cats] = await Promise.all([
    getCustomerTiers(),
    tid ? cachedMscFacets(tid).catch(() => null) : null,
    tid ? listMscCategoryCounts(tid, {}).catch(() => []) : [],
  ]);
  // Kategori önerileri: kart kategori yolundaki ("A > B > C") her ad — sitede kategori ADIYLA (üstleri dahil) eşleşir.
  const catNames = [...new Set(cats.flatMap((c) => c.category.split(">").map((x) => x.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, "tr"));
  return (
    <div>
      <PageHeader title="Müşteri Tipleri" parent="Müşteriler" parentHref="/customers" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Kurumsal müşterilere tip atayın; atanan müşteri <strong>sitede giriş yaptığında</strong> seçili ürün, kategori ya da markalarda
        tipin indirimini sepette alır (ürün sayfasında &quot;Size özel&quot; fiyatı görür). Tip, müşterinin sitedeki hesap e-postasıyla eşleşir;
        müşteri detayından atanır. Kaydedince ayarlar tüm WooCommerce sitelerinize gönderilir (Velocity eklentisi ≥0.74.0 gerekir).
      </p>
      <TiersEditor initial={cfg} brands={facets?.brands ?? []} categories={catNames} />
    </div>
  );
}
