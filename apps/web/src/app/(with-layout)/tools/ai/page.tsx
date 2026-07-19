import PageHeader from "@/components/layout/PageHeader";
import { getAiToolData } from "./actions";
import { AiSettingsForm } from "./AiSettingsForm";

export const dynamic = "force-dynamic";

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Entegrasyonlar" };

export default async function AiToolPage() {
  const gate = await requireModule("ai_integrations"); if (gate) return gate;
  const { models, settings } = await getAiToolData();
  return (
    <div>
      <PageHeader title="Entegrasyonlar" parent="Araçlar" />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Yapay zeka destekli ürün analizi ve içerik üretimi için kullanılacak modeli seçin ve <strong>kendi API anahtarınızı</strong> girin.
        Kullanım maliyeti doğrudan seçtiğiniz sağlayıcı hesabınıza yansır. Anahtarlar şifreli saklanır ve arayüze geri gösterilmez.
      </p>
      <AiSettingsForm models={models} settings={settings} />
    </div>
  );
}
