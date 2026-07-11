import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { currentTenantId } from "@/lib/tenant";
import { redirect } from "next/navigation";
import { listExportFeeds } from "@velocity/db";
import { EXPORT_SOURCES, DEFAULT_EXPORT_FIELDS } from "@/lib/exportFeeds/generate";
import { ExportsClient } from "./ExportsClient";

export const dynamic = "force-dynamic";

export default async function ExportsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const exports = await listExportFeeds(tid);
  return (
    <div>
      <PageHeader title="Dışa Aktar (XML)" parent="Araçlar" />
      <p className="mb-4 text-sm text-muted-foreground">
        Seçtiğiniz ürünleri — kaynağı ne olursa olsun — kâr marjı ekleyip XML olarak dağıtın.
        Bağlantıyı paylaşın; worker belirlediğiniz aralıkla fiyat/stok/kuru güncelleyerek XML'i yeniden üretir.
      </p>
      <Card><CardContent className="pt-6">
        <ExportsClient exports={exports} sources={EXPORT_SOURCES} defaultFields={DEFAULT_EXPORT_FIELDS} />
      </CardContent></Card>
    </div>
  );
}
