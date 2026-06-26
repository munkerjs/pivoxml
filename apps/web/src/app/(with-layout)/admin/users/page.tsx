import PageHeader from "@/components/layout/PageHeader";

export default function AdminUsersPage() {
  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Kullanıcılar" parent="Yönetim" parentHref="/admin/tenants" />
        <p className="text-muted">Platform genelindeki kullanıcıların yönetimi (yakında).</p>
      </div>
    </div>
  );
}
