import Link from "next/link";
import { redirect } from "next/navigation";
import { getBrandCategoryFacets, tenantHasModule } from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { PivomartWizard } from "./PivomartWizard";
import { AffiliateWizard } from "./AffiliateWizard";
import { StoreBuilderShell } from "./StoreBuilderShell";
import { listBuilderChannels } from "./actions";
import { afWizardData } from "./affiliateActions";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI Mağaza Kurucu" };

export default async function StoreBuilderPage({ searchParams }: { searchParams: Promise<{ channel?: string; tur?: string }> }) {
  const { channel, tur } = await searchParams;
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const session = await auth();
  const isAdmin = !!(session?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin;
  const affiliateOn = isAdmin || (await tenantHasModule(tid, "affiliate"));
  const mode = tur === "affiliate" && affiliateOn ? "affiliate" : "shop";
  const channels = await listBuilderChannels(mode === "affiliate" ? "affiliate" : "store");
  const tab = (id: "shop" | "affiliate", label: string) => (
    <Link href={id === "affiliate" ? "?tur=affiliate" : "?"} className={`rounded-md border px-3 py-1.5 text-sm ${mode === id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>{label}</Link>
  );
  return (
    <div>
      <PageHeader title="AI Mağaza Kurucu" parent="Pazarlama" />
      {affiliateOn && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Mağaza türü:</span>
          {tab("shop", "E-ticaret (Pivomart)")}
          {tab("affiliate", "Affiliate (PivoAffiliate)")}
        </div>
      )}
      {mode === "affiliate" ? (
        <AffiliateWizard channels={channels} data={await afWizardData()} initialChannel={channel} />
      ) : (
        <StoreBuilderShell>
          <ShopWizard tid={tid} channels={channels} channel={channel} />
        </StoreBuilderShell>
      )}
    </div>
  );
}

async function ShopWizard({ tid, channels, channel }: { tid: string; channels: Awaited<ReturnType<typeof listBuilderChannels>>; channel?: string }) {
  const bc = await getBrandCategoryFacets(tid);
  return <PivomartWizard channels={channels} brands={bc.brands} categories={bc.categories} initialChannelId={channel} />;
}
