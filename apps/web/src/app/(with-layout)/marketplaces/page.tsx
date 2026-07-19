import { redirect } from "next/navigation";
import Link from "next/link";
import { listChannelsPage } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { MARKETPLACE_PROVIDERS } from "@/lib/marketplace/registry";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MarketplaceCards } from "./MarketplaceCards";

export const dynamic = "force-dynamic";

export const metadata = { title: "Pazaryerlerim" };

export default async function MarketplacesPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { rows } = await listChannelsPage(tid, { pageIndex: 0, pageSize: 100, kind: "marketplace" });

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Pazaryerlerim" parent="Pazaryeri" parentHref="/marketplaces" />
      <p className="mb-4 text-sm text-muted-foreground">
        Pazaryeri hesaplarınızı bağlayın; <strong>İşlem Bekleyenler</strong>&apos;deki bir ürünü sitelerinize açtığınız gibi
        pazaryerine de açın (Ürün detayı → Aktif Siteler). Fiyat/stok senkronu ve siparişler buradan yönetilir.
      </p>

      {rows.length > 0 && <MarketplaceCards rows={rows.map((r) => ({ id: r.id, name: r.name, type: r.type, testMode: r.testMode, status: r.status, sellerId: r.sellerId, lastConnectedAt: r.lastConnectedAt ? r.lastConnectedAt.toISOString() : null }))} />}

      <h2 className="mb-3 mt-8 text-base font-semibold">Pazaryeri Bağla</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {MARKETPLACE_PROVIDERS.map((p) => (
          <Card key={p.key} className={!p.available ? "opacity-70" : undefined}>
            <CardContent className="flex h-full flex-col gap-2 p-5">
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold">{p.label}</span>
                {p.available ? <Badge variant="success">Hazır</Badge> : <Badge variant="secondary">Yakında</Badge>}
              </div>
              <p className="flex-1 text-sm text-muted-foreground">{p.description}</p>
              {p.available ? (
                <Button asChild className="mt-2 w-fit"><Link href={`/marketplaces/connect/${p.key}`}>{p.label} ile Başla</Link></Button>
              ) : (
                <Button disabled variant="outline" className="mt-2 w-fit">Yakında</Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
