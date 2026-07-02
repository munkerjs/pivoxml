import PageHeader from "@/components/layout/PageHeader";
import { MergeSuggestions } from "./MergeSuggestions";

export const dynamic = "force-dynamic";

export default function MergePage() {
  return (
    <div>
      <PageHeader title="Birleştirme Önerileri" parent="Fiyat Kuralları" parentHref="/pricing-rules" />
      <p className="mb-4 text-sm text-muted-foreground">Yayınlanan ürünlerinize eklenebilecek olası tedarikçi kaynakları (aynı ürün). Onayladığınızda kaynak, ürünün Tedarikçi Kaynakları&apos;na eklenir.</p>
      <MergeSuggestions />
    </div>
  );
}
