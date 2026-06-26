import { count, eq } from "drizzle-orm";
import { getDb, schema } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";
import { togglePlatformAdmin } from "./actions";

export default async function AdminUsersPage() {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      name: schema.users.name,
      isPlatformAdmin: schema.users.isPlatformAdmin,
      createdAt: schema.users.createdAt,
      memberCount: count(schema.memberships.id),
    })
    .from(schema.users)
    .leftJoin(schema.memberships, eq(schema.memberships.userId, schema.users.id))
    .groupBy(schema.users.id);

  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Kullanıcılar" parent="Yönetim" parentHref="/admin" />
        <div className="card">
          <div className="card-body">
            <table className="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>E-posta</th>
                  <th>Ad</th>
                  <th>Tenant</th>
                  <th>Platform Admin</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td>{u.email}</td>
                    <td>{u.name ?? "—"}</td>
                    <td>{u.memberCount}</td>
                    <td>
                      {u.isPlatformAdmin ? (
                        <span className="badge bg-success">Evet</span>
                      ) : (
                        <span className="badge bg-secondary">Hayır</span>
                      )}
                    </td>
                    <td className="text-end">
                      <form
                        action={async () => {
                          "use server";
                          await togglePlatformAdmin(u.id, !u.isPlatformAdmin);
                        }}
                      >
                        <button className="btn btn-sm btn-outline-primary" type="submit">
                          {u.isPlatformAdmin ? "Admin'i kaldır" : "Admin yap"}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
