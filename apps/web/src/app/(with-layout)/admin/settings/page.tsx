import PageHeader from "@/components/layout/PageHeader";

export default function AdminSettingsPage() {
  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Genel Ayarlar" parent="Yönetim" parentHref="/admin/tenants" />
        <p className="text-muted">Platform ayarları (yakında).</p>
      </div>
    </div>
  );
}
