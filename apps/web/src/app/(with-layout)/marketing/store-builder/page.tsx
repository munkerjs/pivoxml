import { redirect } from "next/navigation";
import { getMscFacets, getBrandCategoryFacets } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { StoreBuilderWizard } from "./StoreBuilderWizard";
import { DemoInstaller } from "./DemoInstaller";
import { StoreBuilderShell } from "./StoreBuilderShell";
import { listBuilderChannels } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Mağaza Kurucu" };

export default async function StoreBuilderPage({ searchParams }: { searchParams: Promise<{ channel?: string }> }) {
  const { channel } = await searchParams;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [channels, facets, bc] = await Promise.all([listBuilderChannels(), getMscFacets(tid), getBrandCategoryFacets(tid)]);
  return (
    <div>
      <PageHeader title="AI Mağaza Kurucu" parent="Pazarlama" />
      <StoreBuilderShell
        startTab={channel ? "build" : undefined}
        wizard={<StoreBuilderWizard channels={channels} facets={facets} categories={bc.categories} initialChannelId={channel} />}
        demo={<DemoInstaller channels={channels} />}
      />
    </div>
  );
}
