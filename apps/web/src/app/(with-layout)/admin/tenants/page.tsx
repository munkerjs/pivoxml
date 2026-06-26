import PageHeader from "@/components/layout/PageHeader";

export default function AdminTenantsPage() {
  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Müşteriler" parent="Yönetim" parentHref="/admin" />
        <p className="text-muted">Platform genelindeki müşterilerin (işletmelerin) yönetimi (yakında).</p>
      </div>
    </div>
  );
}
