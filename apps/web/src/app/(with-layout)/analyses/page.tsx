import PageHeader from "@/components/layout/PageHeader";
import { AnalysesGrid } from "./AnalysesGrid";
import { requireModule } from "@/lib/moduleGate";

export const dynamic = "force-dynamic";

export const metadata = { title: "Ürün Analizleri" };

export default async function AnalysesPage() {
  const gate = await requireModule("product_analysis"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="Ürün Analizleri" parent="Ürünler" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Sistemde yapılmış <strong>tüm AI ürün analizleri</strong> tek tabloda. Ürün adı, kategori, sektör özeti,
        anahtar kelime sayısı ve modele göre filtreleyin; satıra tıklayıp analizin tamamını görüntüleyin.
      </p>
      <AnalysesGrid />
    </div>
  );
}
