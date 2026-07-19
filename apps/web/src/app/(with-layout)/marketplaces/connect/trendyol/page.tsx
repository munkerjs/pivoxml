import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { ConnectTrendyolForm } from "./ConnectTrendyolForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Trendyol ile Başla" };

export default function ConnectTrendyolPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Trendyol ile Başla" parent="Pazaryeri" parentHref="/marketplaces" />
      <p className="mb-4 text-sm text-muted-foreground">
        API bilgilerinizi Trendyol Partner panelindeki <strong>Hesap Bilgilerim → Entegrasyon Bilgileri</strong> bölümünden alın.
        Test için Stage ortamını açıp stage panelinden aldığınız bilgileri girin.
      </p>
      <Card><CardContent className="pt-6"><ConnectTrendyolForm /></CardContent></Card>
    </div>
  );
}
