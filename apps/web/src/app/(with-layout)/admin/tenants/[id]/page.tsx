import { notFound } from "next/navigation";
import { getTenantAdminDetail, getTenantUsage, listAssignablePackages, getTenantPortalAccess, LIMITS, type TenantUsage, type LimitKey } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cancelSubAction, assignPackageAction, setAdminAction, setStatusAction, setPortalAccessAction, updateTenantInfoAction, setLimitOverridesAction } from "./actions";
import { ImpersonateButton } from "./ImpersonateButton";
import { DeleteMemberButton } from "./DeleteMemberButton";

const statusBadge: Record<string, React.ReactNode> = {
  active: <Badge variant="success">Aktif</Badge>,
  onboarding: <Badge variant="secondary">Onboarding</Badge>,
  suspended: <Badge variant="destructive">Askıda</Badge>,
};

function Select({ name, options, defaultValue }: { name: string; options: [string, string][]; defaultValue?: string }) {
  return (
    <select name={name} defaultValue={defaultValue} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function UsageRow({ label, current, limit, overridden }: { label: string; current: number; limit: number | null | undefined; overridden?: boolean }) {
  const hasLimit = limit != null && limit > 0;
  const pctVal = hasLimit ? Math.min(100, (current / (limit as number)) * 100) : 0;
  const over = hasLimit && current > (limit as number);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{label}{overridden && <span className="ml-1.5 rounded bg-amber-500/15 px-1 text-[10px] font-medium text-amber-600">özel</span>}</span>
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label className="text-xs">{label}</Label>{children}</div>;
}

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
  const c = detail.company;
  const ov = detail.limitOverrides ?? {};
  const fmtLimit = (v: number | null | undefined) => (v == null ? "sınırsız" : v.toLocaleString("tr-TR"));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <PageHeader title={detail.tenant.name} parent="Müşteriler" parentHref="/admin/tenants" />
        {statusBadge[detail.tenant.status]}
        {sub && <Badge variant="outline">{sub.packageName} · {remainingDays !== null ? `${remainingDays} gün` : "süresiz"}</Badge>}
        <div className="ml-auto">
          {detail.tenant.status === "suspended" ? (
            <form action={setStatusAction.bind(null, id, "active")}><Button type="submit" size="sm" variant="outline">Aktifleştir</Button></form>
          ) : (
            <form action={setStatusAction.bind(null, id, "suspended")}><Button type="submit" size="sm" variant="outline" className="text-destructive hover:text-destructive">Askıya Al</Button></form>
          )}
        </div>
      </div>

      <Tabs defaultValue="genel">
        <TabsList>
          <TabsTrigger value="genel">Genel</TabsTrigger>
          <TabsTrigger value="abonelik">Abonelik & Limitler</TabsTrigger>
          <TabsTrigger value="kullanicilar">Kullanıcılar & Erişim</TabsTrigger>
        </TabsList>

        {/* ---------------------------------------------------------------- GENEL */}
        <TabsContent value="genel" className="mt-4 space-y-4">
          <Card>
            <CardHeader><CardTitle>Müşteri Bilgileri</CardTitle></CardHeader>
            <CardContent>
              <form action={updateTenantInfoAction} className="space-y-4">
                <input type="hidden" name="tenantId" value={id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Müşteri Adı"><Input name="name" defaultValue={detail.tenant.name} /></Field>
                  <Field label="Slug (değiştirilemez)"><Input defaultValue={detail.tenant.slug} disabled /></Field>
                </div>
                <div className="border-t pt-3">
                  <p className="mb-2 text-sm font-medium">Şirket / Fatura Bilgileri</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Resmi Ünvan"><Input name="legalName" defaultValue={c?.legalName ?? ""} /></Field>
                    <Field label="Vergi Dairesi"><Input name="taxOffice" defaultValue={c?.taxOffice ?? ""} /></Field>
                    <Field label="Vergi / TC No"><Input name="taxNumber" defaultValue={c?.taxNumber ?? ""} /></Field>
                    <Field label="E-posta (fatura)"><Input name="email" type="email" defaultValue={c?.email ?? ""} /></Field>
                    <Field label="Telefon"><Input name="phone" defaultValue={c?.phone ?? ""} /></Field>
                    <Field label="Web Sitesi"><Input name="website" defaultValue={c?.website ?? ""} /></Field>
                    <div className="sm:col-span-2"><Field label="Fatura Adresi"><Input name="billingAddress" defaultValue={c?.billingAddress ?? ""} /></Field></div>
                    <Field label="İl"><Input name="city" defaultValue={c?.city ?? ""} /></Field>
                    <Field label="İlçe"><Input name="district" defaultValue={c?.district ?? ""} /></Field>
                    <Field label="Posta Kodu"><Input name="postalCode" defaultValue={c?.postalCode ?? ""} /></Field>
                  </div>
                  {!c && <p className="mt-2 text-xs text-muted-foreground">Şirket profili yok. Tüm zorunlu alanları (ünvan, vergi dairesi/no, adres, il, telefon, e-posta) doldurursanız oluşturulur.</p>}
                </div>
                <div className="flex items-center justify-between border-t pt-3 text-sm">
                  <span className="text-muted-foreground">Kayıt: {new Date(detail.tenant.createdAt).toLocaleString("tr-TR")}</span>
                  <Button type="submit" size="sm">Kaydet</Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>AI Harcaması</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-baseline gap-2"><span className="text-2xl font-bold">${usage.aiCostUsd.toFixed(2)}</span><span className="text-xs text-muted-foreground">toplam</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Bu ay AI isteği</span><span className="tabular-nums">{usage.aiRequests.toLocaleString("tr-TR")}</span></div>
              <UsageRow label="Aylık AI İstek Kotası" current={usage.aiRequests} limit={usage.limits.maxAiRequestsPerMonth} overridden={!!(usage.overrides && "maxAiRequestsPerMonth" in usage.overrides)} />
              <p className="pt-1 text-xs text-muted-foreground">Detay: Yönetim → Yapay Zeka.</p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------------- ABONELİK & LİMİTLER */}
        <TabsContent value="abonelik" className="mt-4 space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Abonelik</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                {sub ? <>
                  <div className="flex justify-between"><span className="text-muted-foreground">Paket</span><span className="font-medium">{sub.packageName} ({sub.billingCycle === "yearly" ? "Yıllık" : "Aylık"})</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Fiyat</span><span className="tabular-nums">${Number(sub.priceUsd).toFixed(2)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Bitiş</span><span>{sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString("tr-TR") : "—"}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Kalan</span><span className={remainingDays !== null && remainingDays <= 7 ? "font-semibold text-destructive" : ""}>{remainingDays !== null ? `${remainingDays} gün` : "—"}</span></div>
                  <form action={cancelSubAction.bind(null, id)} className="pt-1">
                    <Button type="submit" variant="destructive" size="sm">Aboneliği İptal Et</Button>
                  </form>
                </> : <p className="text-muted-foreground">Aktif abonelik yok.</p>}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Paket Ata</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                {packages.length === 0 ? <p className="text-muted-foreground">Aktif paket yok.</p> : (
                  <form action={assignPackageAction} className="space-y-3">
                    <input type="hidden" name="tenantId" value={id} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Paket"><Select name="packageId" options={packages.map((p) => [p.id, p.name])} defaultValue={sub?.packageId} /></Field>
                      <Field label="Döngü"><Select name="cycle" options={[["monthly", "Aylık"], ["yearly", "Yıllık"]]} defaultValue={sub?.billingCycle} /></Field>
                      <Field label="Bitiş Tarihi (opsiyonel)"><Input name="periodEnd" type="date" /></Field>
                      <Field label="Fiyat USD (opsiyonel)"><Input name="priceUsd" inputMode="decimal" placeholder="Paket fiyatı" /></Field>
                    </div>
                    <p className="text-xs text-muted-foreground">Bitiş/fiyat boşsa döngüye göre otomatik hesaplanır. Atama eski aktif aboneliği kapatır.</p>
                    <Button type="submit" size="sm">Paketi Ata</Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>Kullanım & Limitler</CardTitle></CardHeader>
            <CardContent className="grid gap-x-8 gap-y-3 md:grid-cols-2">
              {USAGE_ROWS.map((r) => <UsageRow key={r.field} label={r.label} current={usage[r.field] as number} limit={usage.limits[r.limit]} overridden={!!(usage.overrides && r.limit in usage.overrides)} />)}
              <p className="pt-1 text-xs text-muted-foreground md:col-span-2">Limit = müşteri özel override'ı varsa o, yoksa aktif paket limiti. Boş = sınırsız. <span className="text-amber-600">özel</span> rozeti = pakete göre elle değiştirilmiş.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Müşteriye Özel Limitler (Override)</CardTitle></CardHeader>
            <CardContent>
              <form action={setLimitOverridesAction} className="space-y-3">
                <input type="hidden" name="tenantId" value={id} />
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                  {LIMITS.map((l) => (
                    <div key={l.key} className="space-y-1">
                      <Label className="text-xs">{l.label}</Label>
                      <Input name={`ov_${l.key}`} inputMode="numeric" defaultValue={(ov as Record<string, number | null>)[l.key] ?? ""}
                        placeholder={`Paket: ${fmtLimit(usage.packageLimits[l.key as LimitKey])}`} />
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Boş alan = pakete göre (override yok). Sayı girince o limit bu müşteriye özel uygulanır (gerçek limit kontrolünde de geçerli).</p>
                <Button type="submit" size="sm">Override'ları Kaydet</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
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
        </TabsContent>

        {/* ------------------------------------------------------------- KULLANICILAR */}
        <TabsContent value="kullanicilar" className="mt-4">
          <Card>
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
                    <DeleteMemberButton tenantId={id} userId={m.userId} email={m.email} disabled={m.userId === admin.userId || detail.members.length <= 1} />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          <p className="mt-3 text-xs text-muted-foreground">Aktif oturumlar için: Yönetim → Oturumlar.</p>
        </TabsContent>
      </Tabs>
    </div>
  );
}
