import { listTenantsPage } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { SendForm } from "./SendForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Bildirim Gönder" };

export default async function AdminNotificationsPage() {
  const { rows } = await listTenantsPage({ pageIndex: 0, pageSize: 10000 });
  const tenants = rows.map((r) => ({ id: r.id, name: r.name }));

  return (
    <div>
      <PageHeader title="Bildirim Gönder" parent="Yönetim" parentHref="/admin" />
      <p className="mb-4 text-sm text-muted-foreground">Kullanıcılara sistem bildirimi gönderin. Tüm müşterilere veya seçili müşterilere iletilir.</p>
      <Card><CardContent><SendForm tenants={tenants} /></CardContent></Card>
    </div>
  );
}
