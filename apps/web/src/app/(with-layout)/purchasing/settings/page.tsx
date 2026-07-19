import { redirect } from "next/navigation";
import { currentTenantId } from "@/lib/tenant";
import { getPurchasingSettings } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import SettingsForm from "./SettingsForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tedarik Ayarları" };

export default async function PurchasingSettingsPage() {
  const tid = await currentTenantId();
  if (!tid) redirect("/login");
  const settings = await getPurchasingSettings(tid);
  return (
    <div className="space-y-6">
      <PageHeader title="Tedarik Ayarları" parent="Tedarik Yönetimi" />
      <SettingsForm initial={{ ...settings, lastRunAt: settings.lastRunAt ? settings.lastRunAt.toISOString() : null }} />
    </div>
  );
}
