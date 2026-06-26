import { auth } from "@/auth";
import { withTenant, schema } from "@velocity/db";
import PageHeader from "@/components/layout/PageHeader";

type Membership = { tenantId: string; tenantSlug: string; role: string };

export default async function DashboardPage() {
  const session = await auth();
  const memberships =
    ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  const active = memberships[0];

  let jobRunCount = 0;
  if (active) {
    const rows = await withTenant(active.tenantId, (tx) =>
      tx.select().from(schema.jobRuns),
    );
    jobRunCount = rows.length;
  }

  return (
    <div className="page-content">
      <div className="container-fluid">
        <PageHeader title="Kontrol Paneli" />
        <p className="text-muted">
          Aktif tenant: <strong>{active?.tenantSlug ?? "—"}</strong> · Rol:{" "}
          {active?.role ?? "—"}
        </p>
        <p className="text-muted">
          Bu tenant için iş kaydı (job_runs): <strong>{jobRunCount}</strong>
        </p>
      </div>
    </div>
  );
}
