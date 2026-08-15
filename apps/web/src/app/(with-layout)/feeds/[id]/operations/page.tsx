import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Lock, PackageSearch, PackagePlus, ShoppingCart, PackageX, SlidersHorizontal, GitBranch, ScrollText, Download, Info } from "lucide-react";
import { getFeed, tenantHasModule } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FeedTabs } from "../../FeedTabs";
import { ManualTrigger } from "./ManualTrigger";
import { ProductInspector } from "./ProductInspector";
import { PriceAudit } from "./PriceAudit";
import { getFeedOpsSummary } from "./actions";
import { FeedResyncButton, FeedConvertAdoptedButton } from "./FeedQuickOps";

export const dynamic = "force-dynamic";

export const metadata = { title: "Feed İşlemleri" };

export default async function FeedOperationsPage({ params }: { params: Promise<{ id: string }> }) {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const { id } = await params;
  const feed = await getFeed(tid, id);
  if (!feed) notFound();
  const canManual = await tenantHasModule(tid, "manual_trigger");
  const summary = await getFeedOpsSummary(id);

  const stat = (label: string, value: number | string, Icon: React.ElementType, tone?: string) => (
    <div className="rounded-lg border bg-card px-3 py-2.5"><div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" /> {label}</div><div className={`mt-0.5 text-xl font-bold tabular-nums ${tone ?? ""}`}>{value}</div></div>
  );
  const shortcut = (href: string, label: string, Icon: React.ElementType) => (
    <Link href={href} className="flex items-center gap-2 rounded-md border p-2.5 text-sm transition-colors hover:bg-accent/50"><Icon className="size-4 text-muted-foreground" /> {label}</Link>
  );

  return (
    <div>
      <PageHeader title={feed.name} parent="Tedarikçi Feedleri" parentHref="/feeds" />
      <FeedTabs feedId={id} />

      {summary && (
        <Card className="mb-6">
          <CardHeader className="pb-2"><CardTitle>Durum &amp; Hızlı İşlemler</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stat("Havuzdaki Ürün", summary.pool.all.toLocaleString("tr-TR"), PackageSearch)}
              {stat("Yeni Gelen", summary.pool.new.toLocaleString("tr-TR"), PackagePlus, "text-emerald-600")}
              {stat("Kaldırılan", summary.pool.removed.toLocaleString("tr-TR"), PackageX, summary.pool.removed > 0 ? "text-amber-600" : undefined)}
              {stat("Yayında", summary.published.toLocaleString("tr-TR"), ShoppingCart, "text-primary")}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Son çalışma: {summary.lastRun ? `${summary.lastRun.status}${summary.lastRun.finishedAt ? " · " + new Date(summary.lastRun.finishedAt).toLocaleString("tr-TR") : ""}` : "henüz yok"}</span>
              <FeedResyncButton feedId={id} publishedCount={summary.published} />
              <FeedConvertAdoptedButton feedId={id} />
              {feed.xmlUrl && (
                <a href={`/feeds/${id}/operations/xml`}
                  className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm transition-colors hover:bg-accent/50">
                  <Download className="size-4 text-muted-foreground" /> XML&apos;i İndir
                </a>
              )}
            </div>
            {feed.xmlUrl && (
              <div className="flex items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-700 dark:text-sky-400">
                <Info className="mt-0.5 size-4 shrink-0" />
                <span>
                  <strong>XML&apos;i İndir</strong>, dosyayı tedarikçiden <strong>şu an</strong> indirir — senkronun okuduğu kopyayı arşivlemiyoruz
                  (büyük feed&apos;lerde yüzlerce MB olur). Senkronla birebir aynı adres, aynı kimlik bilgileri ve
                  <strong> önbelleksiz</strong> çekilir; yani bir sonraki senkronun okuyacağı içeriktir.
                  {summary.lastRun?.startedAt && <> Son senkron bu adresi <strong>{new Date(summary.lastRun.startedAt).toLocaleString("tr-TR")}</strong> tarihinde okumuştu — tedarikçi o tarihten sonra güncellediyse dosya farklı olabilir.</>}
                </span>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {shortcut(`/feeds/${id}/products`, "Ürün Havuzu (bu feed)", PackageSearch)}
              {shortcut(`/feeds/${id}/mappings`, "Alan Eşleştirmeleri", GitBranch)}
              {shortcut(`/feeds/${id}/rules`, "XML Kuralları", SlidersHorizontal)}
              {shortcut(`/feeds/${id}/logs`, "Çalışma Kayıtları", ScrollText)}
            </div>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{!canManual && <Lock className="size-4 text-muted-foreground" />}Manuel Tetikleme</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-muted-foreground">
            XML kaynağını şimdi okuyup ürünleri Ürün Havuzu&apos;na getirir. Zamanlanmış görevlerden bağımsız çalışır.
          </p>
          <ManualTrigger feedId={id} locked={!canManual} />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Fiyat Denetimi</CardTitle>
        </CardHeader>
        <CardContent>
          <PriceAudit feedId={id} />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Ürün Teşhis / İnceleme</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-muted-foreground">
            Bir matchValue girin; o ürünün ham XML bloğunu, eşleştirme &amp; filtre kurallarından geçip geçmediğini ve girdiğiniz kâra göre elde edeceğiniz net kâr/iskonto hesabını gösterir.
          </p>
          <ProductInspector feedId={id} />
        </CardContent>
      </Card>
    </div>
  );
}
