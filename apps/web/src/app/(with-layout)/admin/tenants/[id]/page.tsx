import { notFound } from "next/navigation";
import { getTenantAdminDetail, getTenantUsage, listAssignablePackages, getTenantPortalAccess, type TenantUsage, type LimitKey } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cancelSubAction, assignPackageAction, setAdminAction, setStatusAction, setPortalAccessAction } from "./actions";
import { ImpersonateButton } from "./ImpersonateButton";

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

function UsageRow({ label, current, limit }: { label: string; current: number; limit: number | null | undefined }) {
  const hasLimit = limit != null && limit > 0;
  const pctVal = hasLimit ? Math.min(100, (current / (limit as number)) * 100) : 0;
  const over = hasLimit && current > (limit as number);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className={`tabular-nums ${over ? "font-semibold text-destructive" : ""}`}>{current.toLocaleString("tr-TR")}{hasLimit ? ` / ${(limit as number).toLocaleString("tr-TR")}` : " · sınırsız"}</span>
      </div>
      {hasLimit && <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${over ? "bg-destructive" : "bg-primary"}`} style={{ width: `${Math.max(pctVal, 2)}%` }} /></div>}
    </div>
  );
}

const USAGE_ROWS: { label: string; field: keyof TenantUsage; limit: LimitKey }[] = [
  { label: "Tedarikçiler", field: "suppliers", limit: "maxSuppliers" },
  { label: "Feed'ler", field: "feeds", limit: "maxFeeds" },
  { label: "Havuz Ürünleri", field: "poolProducts", limit: "maxProducts" },
  { label: "Satış Kartları", field: "mscCards", limit: "maxMscCards" },
  { label: "Siteler", field: "channels", limit: "maxChannels" },
  { label: "Rakip Takip", field: "competitorTracked", limit: "maxCompetitorProducts" },
  { label: "AI Görünürlük Sitesi", field: "aiVisibilityTargets", limit: "maxAiVisibilityTargets" },
  { label: "Kullanıcılar", field: "users", limit: "maxUsers" },
];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<{ title: string }> {
  try {
    const { id } = await params;
    const detail = await getTenantAdminDetail(id);
    const name = detail?.tenant.name?.trim();
    if (!name) return { title: "Müşteri" };
    return { title: name.length > 60 ? `${name.slice(0, 59)}…` : name };
  } catch {
    return { title: "Müşteri" };
  }
}

export default async function TenantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePlatformAdmin();
  const { id } = await params;
  const detail = await getTenantAdminDetail(id);
  if (!detail) notFound();
  const [packages, usage, portal] = await Promise.all([listAssignablePackages(), getTenantUsage(id), getTenantPortalAccess(id)]);

  const sub = detail.subscription;
  const remainingDays = sub?.currentPeriodEnd
    ? Math.max(0, Math.ceil((new Date(sub.currentPeriodEnd).getTime() - Date.now()) / 86_400_000))
    : null;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <PageHeader title={detail.tenant.name} parent="Müşteriler" parentHref="/admin/tenants" />
        {statusBadge[detail.tenant.status]}
        <div className="ml-auto">
          {detail.tenant.status === "suspended" ? (
            <form action={setStatusAction.bind(null, id, "active")}><Button type="submit" size="sm" variant="outline">Aktifleştir</Button></form>
          ) : (
            <form action={setStatusAction.bind(null, id, "suspended")}><Button type="submit" size="sm" variant="outline" className="text-destructive hover:text-destructive">Askıya Al</Button></form>
          )}
        </div>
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
        <CardHeader><CardTitle>Dükkân Portalı (Üyelik)</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Mevcut durum:</span>
            {portal.enabled ? <Badge variant="success">Aktif</Badge> : <Badge variant="secondary">Pasif</Badge>}
            {portal.enabled && <span className="text-muted-foreground">· Dükkân limiti: {portal.shopLimit ?? "sınırsız"}</span>}
          </div>
          <p className="text-xs text-muted-foreground">Bu özellik paketten bağımsızdır; müşteriye özel açılır. Aktifleştirilince müşteri menüsünde Dükkânlar, Dükkân Ürünleri, Dükkân Siparişleri ve Keşfet görünür.</p>
          <form action={setPortalAccessAction} className="flex flex-wrap items-end gap-2 border-t pt-3">
            <input type="hidden" name="tenantId" value={id} />
            <div className="w-32"><Label className="mb-1 block text-xs">Durum</Label><Select name="enabled" options={portal.enabled ? [["true", "Aktif"], ["false", "Pasif"]] : [["false", "Pasif"], ["true", "Aktif"]]} /></div>
            <div className="w-40"><Label className="mb-1 block text-xs">Dükkân Limiti</Label><Input name="shopLimit" defaultValue={portal.shopLimit ?? ""} placeholder="Boş = sınırsız" inputMode="numeric" /></div>
            <Button type="submit" size="sm">Kaydet</Button>
          </form>
        </CardContent>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Kullanım & Limitler</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {USAGE_ROWS.map((r) => <UsageRow key={r.field} label={r.label} current={usage[r.field] as number} limit={usage.limits[r.limit]} />)}
            <p className="pt-1 text-xs text-muted-foreground">Limitler aktif paketten gelir. Boş limit = sınırsız.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>AI Harcaması</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-baseline gap-2"><span className="text-2xl font-bold">${usage.aiCostUsd.toFixed(2)}</span><span className="text-xs text-muted-foreground">toplam</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Toplam AI İsteği</span><span className="tabular-nums">{usage.aiRequests.toLocaleString("tr-TR")}</span></div>
            <UsageRow label="Aylık AI İstek Kotası" current={usage.aiRequests} limit={usage.limits.maxAiRequestsPerMonth} />
            <p className="pt-1 text-xs text-muted-foreground">Detay: Yönetim → Yapay Zeka.</p>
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
              <div className="flex items-center gap-2">
                <ImpersonateButton userId={m.userId} email={m.email} />
                <form action={setAdminAction}>
                  <input type="hidden" name="tenantId" value={id} />
                  <input type="hidden" name="userId" value={m.userId} />
                  <input type="hidden" name="value" value={(!m.isPlatformAdmin).toString()} />
                  <Button type="submit" variant="outline" size="sm" disabled={!m.isPlatformAdmin ? false : m.userId === admin.userId}>
                    {m.isPlatformAdmin ? "Admin'i Kaldır" : "Admin Yap"}
                  </Button>
                </form>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
