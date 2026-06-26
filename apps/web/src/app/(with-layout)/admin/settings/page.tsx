import { getPlatformSettings } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import SettingsForm from "./SettingsForm";

export default async function AdminSettingsPage() {
  const s = await getPlatformSettings();
  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Genel Ayarlar" parent="Yönetim" parentHref="/admin" />
        <SettingsForm settings={s} />
      </div>
    </div>
  );
}
