import { redirect } from "next/navigation";
import { getBrandCategoryFacets } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { PivomartWizard } from "./PivomartWizard";
import { StoreBuilderShell } from "./StoreBuilderShell";
import { listBuilderChannels } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Mağaza Kurucu" };

export default async function StoreBuilderPage({ searchParams }: { searchParams: Promise<{ channel?: string }> }) {
  const { channel } = await searchParams;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [channels, bc] = await Promise.all([listBuilderChannels(), getBrandCategoryFacets(tid)]);
  return (
    <div>
      <PageHeader title="AI Mağaza Kurucu" parent="Pazarlama" />
      <StoreBuilderShell>
        <PivomartWizard channels={channels} brands={bc.brands} categories={bc.categories} initialChannelId={channel} />
      </StoreBuilderShell>
    </div>
  );
}
