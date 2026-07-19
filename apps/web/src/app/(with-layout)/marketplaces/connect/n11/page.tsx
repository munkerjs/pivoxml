import { notFound } from "next/navigation";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { getProviderMeta } from "@/lib/marketplace/registry";
import { ConnectMarketplaceForm } from "../ConnectMarketplaceForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "N11 ile Başla" };

export default function ConnectN11Page() {
  const meta = getProviderMeta("n11");
  if (!meta) notFound();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="N11 ile Başla" parent="Pazaryeri" parentHref="/marketplaces" />
      <p className="mb-4 text-sm text-muted-foreground">{meta.connectHint}</p>
      <Card><CardContent className="pt-6"><ConnectMarketplaceForm meta={meta} /></CardContent></Card>
    </div>
  );
}
