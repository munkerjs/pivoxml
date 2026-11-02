import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { NextStepCard } from "../NextStepCard";

export const metadata = { title: "Affiliate İçerikler" };

export default async function AffiliateContentsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="İçerikler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <NextStepCard items={[
        "Ürünün toplanan yorumları, görselleri ve videolarından AI ile içerik üretimi: inceleme yazısı, artı/eksi özeti, SSS, karşılaştırma.",
        "Yorumlardan senaryo + seslendirme ile kısa/uzun video ve YouTube açıklaması, etiketleri, kapak görseli.",
        "Her içerik ürüne bağlı; düzenle, onayla, yayına hazırla.",
      ]} />
    </div>
  );
}
