import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { StoreBuilderWizard } from "./StoreBuilderWizard";
import { listBuilderChannels } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Mağaza Kurucu" };

export default async function StoreBuilderPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const channels = await listBuilderChannels();
  return (
    <div>
      <PageHeader title="AI Mağaza Kurucu" parent="Pazarlama" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Tek bir niş yazın → yapay zekâ tasarım (renk/font), içerik (ana sayfa, USP, SSS) ve havuzdan ürün seçim planı üretsin →
        önizleyip onaylayınca WooCommerce siteniz uçtan uca kurulsun (Elementor ana sayfa + Türkçe yasal sayfalar + menü + ürünler).
      </p>
      <StoreBuilderWizard channels={channels} />
    </div>
  );
}
