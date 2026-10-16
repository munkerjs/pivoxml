import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { currentTenantId } from "@/lib/tenant";
import { getAiToolData } from "./actions";
import { AiSettingsForm } from "./AiSettingsForm";
import { AiUsageTab, type UsageParams } from "./AiUsageTab";

export const dynamic = "force-dynamic";

import { requireModule } from "@/lib/moduleGate";

export const metadata = { title: "Entegrasyonlar" };

const TABS = [
  { key: "settings", label: "Model ve API Anahtarları" },
  { key: "usage", label: "AI Kullanımı ve Maliyet" },
] as const;

export default async function AiToolPage({ searchParams }: { searchParams: Promise<UsageParams & { tab?: string }> }) {
  const gate = await requireModule("ai_integrations"); if (gate) return gate;
  const sp = await searchParams;
  const tab = sp.tab === "usage" ? "usage" : "settings";
  const tid = await currentTenantId();
  return (
    <div>
      <PageHeader title="Entegrasyonlar" parent="Araçlar" />
      <nav className="mb-4 flex gap-1 border-b" aria-label="Entegrasyonlar sekmeleri">
        {TABS.map((t) => (
          <Link key={t.key} href={t.key === "settings" ? "/tools/ai" : "/tools/ai?tab=usage"} aria-current={tab === t.key ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${tab === t.key ? "border-[var(--link)] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === "usage" && tid ? <AiUsageTab tenantId={tid} params={sp} /> : <SettingsTab />}
    </div>
  );
}

async function SettingsTab() {
  const { models, settings } = await getAiToolData();
  return (
    <>
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Yapay zeka destekli ürün analizi ve içerik üretimi için kullanılacak modeli seçin ve <strong>kendi API anahtarınızı</strong> girin.
        Kullanım maliyeti doğrudan seçtiğiniz sağlayıcı hesabınıza yansır. Anahtarlar şifreli saklanır ve arayüze geri gösterilmez.
      </p>
      <AiSettingsForm models={models} settings={settings} />
    </>
  );
}
