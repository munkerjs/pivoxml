import { getPlatformSettings, listAiModels } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import SettingsForm from "./SettingsForm";

export const metadata = { title: "Genel Ayarlar" };

export default async function AdminSettingsPage() {
  const [s, aiModels] = await Promise.all([getPlatformSettings(), listAiModels()]);
  return (
    <div>
      <PageHeader title="Genel Ayarlar" parent="Yönetim" parentHref="/admin" />
      <SettingsForm settings={s} aiModels={aiModels} />
    </div>
  );
}
