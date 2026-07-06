import { redirect } from "next/navigation";
import { getMscFacets } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { ManualArea } from "./ManualArea";

export const dynamic = "force-dynamic";

export default async function ManualProductsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const facets = await getMscFacets(tid);

  return (
    <div>
      <PageHeader title="Manuel Ürünler" parent="Ürünler" parentHref="/msc" />
      <p className="mb-4 text-sm text-muted-foreground">
        XML/feed&apos;den gelmeyen, elle açtığınız ürünler. Formu doldurup kaydedince kart{" "}
        <strong>İşlem Bekleyenler</strong>&apos;e düşer; detayını tamamlayıp istediğiniz siteye yayınlarsınız.
        Feed senkronları bu kartlara <strong>dokunmaz</strong> — fiyatı ve stoğu siz yönetirsiniz.
      </p>
      <ManualArea facets={facets} />
    </div>
  );
}
