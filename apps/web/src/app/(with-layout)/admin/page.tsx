import { getDb, schema } from "@velocity/db";
import { count, desc, eq } from "drizzle-orm";
import PageHeader from "@/components/layout/PageHeader";

export default async function AdminDashboardPage() {
  const db = getDb();
  const [{ value: tenantCount }] = await db.select({ value: count() }).from(schema.tenants);
  const [{ value: userCount }] = await db.select({ value: count() }).from(schema.users);
  const [{ value: adminCount }] = await db
    .select({ value: count() })
    .from(schema.users)
    .where(eq(schema.users.isPlatformAdmin, true));
  const recent = await db
    .select({ email: schema.users.email, createdAt: schema.users.createdAt })
    .from(schema.users)
    .orderBy(desc(schema.users.createdAt))
    .limit(5);

  const cards = [
    { label: "Müşteri", value: tenantCount, icon: "ri-building-2-line" },
    { label: "Kullanıcı", value: userCount, icon: "ri-team-line" },
    { label: "Platform Admin", value: adminCount, icon: "ri-shield-user-line" },
  ];

  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Yönetim Paneli" parent="Yönetim" parentHref="/admin" />
        <div className="row">
          {cards.map((c) => (
            <div className="col-md-4" key={c.label}>
              <div className="card">
                <div className="card-body d-flex align-items-center">
                  <i className={`${c.icon} fs-1 text-primary me-3`}></i>
                  <div>
                    <div className="fs-3 fw-bold">{c.value}</div>
                    <div className="text-muted">{c.label}</div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-header"><h5 className="mb-0">Son Kayıtlar</h5></div>
          <div className="card-body">
            <ul className="list-unstyled mb-0">
              {recent.map((r, i) => (
                <li key={i} className="d-flex justify-content-between py-1 border-bottom">
                  <span>{r.email}</span>
                  <span className="text-muted">{new Date(r.createdAt).toLocaleString("tr-TR")}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
