import PageHeader from "@/components/layout/PageHeader";
import { requireModule } from "@/lib/moduleGate";
import { NextStepCard } from "../NextStepCard";

export const metadata = { title: "Affiliate İstatistikler" };

export default async function AffiliateStatsPage() {
  const gate = await requireModule("affiliate"); if (gate) return gate;
  return (
    <div>
      <PageHeader title="İstatistikler" parent="Affiliate Marketing" parentHref="/affiliate/products" />
      <NextStepCard items={[
        "Ürün ve site bazında “Amazon’da gör” tıklamaları (PivoAffiliate teması üzerinden).",
        "En çok tıklanan ürünler, kategoriler ve markalar; içerik/video performansı.",
        "Fiyat değişimi takibi ve fiyatı düşen ürünler.",
      ]} />
    </div>
  );
}
