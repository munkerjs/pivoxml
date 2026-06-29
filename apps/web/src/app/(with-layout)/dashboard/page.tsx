import { auth } from "@/auth";
import { withTenant, schema } from "@velocity/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, Building2, ShieldCheck } from "lucide-react";

type Membership = { tenantId: string; tenantSlug: string; role: string };

export default async function DashboardPage() {
  const session = await auth();
  const memberships = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  const active = memberships[0];

  let jobRunCount = 0;
  if (active) {
    const rows = await withTenant(active.tenantId, (tx) => tx.select().from(schema.jobRuns));
    jobRunCount = rows.length;
  }

  const stats = [
    { label: "Aktif Hesap", value: active?.tenantSlug ?? "—", icon: Building2 },
    { label: "Rol", value: active?.role ?? "—", icon: ShieldCheck },
    { label: "İş Kaydı (job_runs)", value: String(jobRunCount), icon: Activity },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Kontrol Paneli</h2>
        <p className="text-muted-foreground">Velocity paneline hoş geldiniz.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">{s.label}</CardTitle>
                <Icon className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{s.value}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Modüller</CardTitle>
          <CardDescription>Çekirdek özellikler yakında bu panele bağlanacak.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {["Tedarikçiler", "İçe Aktarma", "Kurallar", "Eşleştirme", "Ürünler", "Kanallar"].map((m) => (
            <Badge key={m} variant="secondary">{m}</Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
