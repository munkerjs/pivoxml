import { getDb, schema } from "@velocity/db";
import { count, desc, eq } from "drizzle-orm";
import { Building2, Users, ShieldCheck } from "lucide-react";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function AdminDashboardPage() {
  const db = getDb();
  const [{ value: tenantCount }] = await db.select({ value: count() }).from(schema.tenants);
  const [{ value: userCount }] = await db.select({ value: count() }).from(schema.users);
  const [{ value: adminCount }] = await db
    .select({ value: count() }).from(schema.users).where(eq(schema.users.isPlatformAdmin, true));
  const recent = await db
    .select({ email: schema.users.email, createdAt: schema.users.createdAt })
    .from(schema.users).orderBy(desc(schema.users.createdAt)).limit(5);

  const cards = [
    { label: "Müşteri", value: tenantCount, icon: Building2 },
    { label: "Kullanıcı", value: userCount, icon: Users },
    { label: "Platform Admin", value: adminCount, icon: ShieldCheck },
  ];

  return (
    <div>
      <PageHeader title="Yönetim Paneli" parent="Yönetim" parentHref="/admin" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Card key={c.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">{c.label}</CardTitle>
                <Icon className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent><div className="text-2xl font-bold">{c.value}</div></CardContent>
            </Card>
          );
        })}
      </div>
      <Card className="mt-4">
        <CardHeader><CardTitle>Son Kayıtlar</CardTitle></CardHeader>
        <CardContent>
          <ul className="divide-y">
            {recent.map((r, i) => (
              <li key={i} className="flex justify-between py-2 text-sm">
                <span>{r.email}</span>
                <span className="text-muted-foreground">{new Date(r.createdAt).toLocaleString("tr-TR")}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
