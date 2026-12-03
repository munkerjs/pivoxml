import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { HealthClient } from "./HealthClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Site Sağlığı" };

export default async function SiteHealthPage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Site Sağlığı" parent="SEO" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sitenizin Google&apos;da neden görünmediğini tek ekranda gösterir: site haritası, robots.txt, örnek ürün sayfaları, Google&apos;ın dizin
        kararları ve ürün içerikleri her gün otomatik denetlenir. Sorunlar önem sırasıyla listelenir; içerik sorunları tek tıkla toplu düzeltilir.
        Sitede hiçbir şey değiştirilmez.
      </p>
      <HealthClient />
    </div>
  );
}
