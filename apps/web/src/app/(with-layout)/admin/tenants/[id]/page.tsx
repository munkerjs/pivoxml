import { notFound } from "next/navigation";
import { getTenantAdminDetail, listActivePackages } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cancelSubAction, assignPackageAction, setAdminAction } from "./actions";

const statusBadge: Record<string, React.ReactNode> = {
  active: <Badge variant="success">Aktif</Badge>,
  onboarding: <Badge variant="secondary">Onboarding</Badge>,
  suspended: <Badge variant="destructive">Askıda</Badge>,
};

function Select({ name, options }: { name: string; options: [string, string][] }) {
  return (
    <select name={name} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

export default async function TenantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePlatformAdmin();
  const { id } = await params;
  const detail = await getTenantAdminDetail(id);
  if (!detail) notFound();
  const packages = await listActivePackages();

  const sub = detail.subscription;
  const remainingDays = sub?.currentPeriodEnd
    ? Math.max(0, Math.ceil((new Date(sub.currentPeriodEnd).getTime() - Date.now()) / 86_400_000))
    : null;

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <PageHeader title={detail.tenant.name} parent="Müşteriler" parentHref="/admin/tenants" />
        {statusBadge[detail.tenant.status]}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Müşteri Bilgileri</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Slug</span><span>{detail.tenant.slug}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Kayıt</span><span>{new Date(detail.tenant.createdAt).toLocaleString("tr-TR")}</span></div>
            {detail.company && <>
              <div className="flex justify-between"><span className="text-muted-foreground">Resmi Ünvan</span><span>{detail.company.legalName}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Vergi No</span><span>{detail.company.taxNumber}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">İl</span><span>{detail.company.city}</span></div>
            </>}
            {!detail.company && <p className="text-muted-foreground">Fatura/şirket bilgisi girilmemiş.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Abonelik</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {sub ? <>
              <div className="flex justify-between"><span className="text-muted-foreground">Paket</span><span className="font-medium">{sub.packageName} ({sub.billingCycle === "yearly" ? "Yıllık" : "Aylık"})</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Bitiş</span><span>{sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString("tr-TR") : "—"}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Kalan</span><span>{remainingDays !== null ? `${remainingDays} gün` : "—"}</span></div>
              <form action={cancelSubAction.bind(null, id)} className="pt-1">
                <Button type="submit" variant="destructive" size="sm">Aboneliği İptal Et</Button>
              </form>
            </> : <p className="text-muted-foreground">Aktif abonelik yok.</p>}

            <div className="border-t pt-3">
              <Label className="mb-2 block">Paket Ata</Label>
              {packages.length === 0 ? <p className="text-muted-foreground">Aktif paket yok.</p> : (
                <form action={assignPackageAction} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="tenantId" value={id} />
                  <div className="min-w-[160px] flex-1"><Select name="packageId" options={packages.map((p) => [p.id, p.name])} /></div>
                  <div className="w-28"><Select name="cycle" options={[["monthly", "Aylık"], ["yearly", "Yıllık"]]} /></div>
                  <Button type="submit" size="sm">Ata</Button>
                </form>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>Kullanıcılar</CardTitle></CardHeader>
        <CardContent className="divide-y p-0">
          {detail.members.map((m) => (
            <div key={m.userId} className="flex items-center justify-between px-4 py-3">
              <div>
                <div className="font-medium">{m.email}</div>
                <div className="text-sm text-muted-foreground">{m.name ?? "—"} · {m.role}
                  {m.isPlatformAdmin && <Badge variant="success" className="ml-2">Platform Admin</Badge>}
                </div>
              </div>
              <form action={setAdminAction}>
                <input type="hidden" name="tenantId" value={id} />
                <input type="hidden" name="userId" value={m.userId} />
                <input type="hidden" name="value" value={(!m.isPlatformAdmin).toString()} />
                <Button type="submit" variant="outline" size="sm" disabled={!m.isPlatformAdmin ? false : m.userId === admin.userId}>
                  {m.isPlatformAdmin ? "Admin'i Kaldır" : "Admin Yap"}
                </Button>
              </form>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
