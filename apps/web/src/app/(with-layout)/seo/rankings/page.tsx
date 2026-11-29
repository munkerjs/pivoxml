import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { RankingsClient } from "./RankingsClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sıralama Takibi" };

export default async function RankingsPage() {
  const gate = await requireModule("msc"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Sıralama Takibi" parent="SEO" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sitedeki her ürünün Google aramalarındaki <strong>ortalama sırası</strong> (1 = ilk sonuç), kaç kez gösterildiği ve önceki döneme göre
        yükselip düşmediği. Veri Search Console&apos;dan gelir (yaklaşık 3 gün geriden). &quot;Görünmüyor&quot; ve 20&apos;nin gerisindeki ürünler,
        blog yazısıyla desteklenecek ilk adaylardır.
      </p>
      <RankingsClient />
    </div>
  );
}
