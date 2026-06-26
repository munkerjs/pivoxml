import PageHeader from "@/components/layout/PageHeader";

export default function AdminTenantsPage() {
  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Tenant'lar" parent="Yönetim" parentHref="/admin/tenants" />
        <p className="text-muted">Platform genelindeki kiracıların yönetimi (yakında).</p>
      </div>
    </div>
  );
}
