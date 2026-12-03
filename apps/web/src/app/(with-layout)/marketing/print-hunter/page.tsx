import { redirect } from "next/navigation";
import { listAllCatalog, getPrintHunterSettingsRaw } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import PageHeader from "@/components/layout/PageHeader";
import { normalizeHunterSettings } from "@/lib/printHunter/core";
import { HunterClient } from "./HunterClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "3D Baskı Avcısı" };

export default async function PrintHunterPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const [catalog, settings] = await Promise.all([listAllCatalog(tid), getPrintHunterSettingsRaw(tid)]);
  return (
    <div>
      <PageHeader title="3D Baskı Avcısı" parent="Pazarlama" />
      <p className="mb-4 text-sm text-muted-foreground">
        Satılan ürünlerinizi alan müşteriye &quot;bunu da al&quot; diye gösterilecek, yazıcınızda basılıp kârla satılabilecek tamamlayıcı ürünleri bulur.
        Model sitelerine sunucudan bağlanılmaz: arama linkleri sizin tarayıcınızda açılır, modeli isterseniz kendiniz tasarlarsınız.
      </p>
      <HunterClient catalog={catalog} initialSettings={normalizeHunterSettings(settings)} />
    </div>
  );
}
