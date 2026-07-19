import Link from "next/link";
import { getPlatformStats } from "@velocity/db";
import { Building2, Users, ShieldCheck, CreditCard, DollarSign, Bot, UserPlus, Activity, Package, Timer, FileText, Settings, ArrowRight } from "lucide-react";
import PageHeader from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const statusBadge: Record<string, React.ReactNode> = {
  active: <Badge variant="success">Aktif</Badge>,
  onboarding: <Badge variant="secondary">Onboarding</Badge>,
  suspended: <Badge variant="destructive">Askıda</Badge>,
};

export const dynamic = "force-dynamic";

export const metadata = { title: "Yönetim Paneli" };

export default async function AdminDashboardPage() {
  const s = await getPlatformStats();

  const kpis = [
    { label: "Müşteriler", value: s.tenants.total.toLocaleString("tr-TR"), sub: `${s.tenants.active} aktif · ${s.tenants.suspended} askıda`, icon: Building2, href: "/admin/tenants" },
    { label: "Aktif Abonelik", value: s.activeSubscriptions.toLocaleString("tr-TR"), sub: `${s.tenants.onboarding} onboarding`, icon: CreditCard, href: "/admin/tenants" },
    { label: "Aylık Gelir (MRR)", value: "$" + s.mrrUsd.toLocaleString("tr-TR", { maximumFractionDigits: 0 }), sub: "aktif aboneliklerden", icon: DollarSign, accent: "text-emerald-600" },
    { label: "Toplam AI Maliyeti", value: "$" + s.aiCostUsd.toFixed(2), sub: `${s.aiRequests.toLocaleString("tr-TR")} istek`, icon: Bot, href: "/admin/settings" },
  ];
  const mini = [
    { label: "Kullanıcı", value: s.users, icon: Users },
    { label: "Platform Admin", value: s.platformAdmins, icon: ShieldCheck },
    { label: "30g Yeni Kayıt", value: s.signups30d, icon: UserPlus },
  ];
  const links = [
    { label: "Müşteriler", href: "/admin/tenants", icon: Building2 },
    { label: "Paketler", href: "/admin/packages", icon: Package },
    { label: "Kullanıcılar", href: "/admin/users", icon: Users },
    { label: "Cron & Kuyruk", href: "/admin/queues", icon: Timer },
    { label: "İçerikler", href: "/admin/content", icon: FileText },
    { label: "Genel Ayarlar", href: "/admin/settings", icon: Settings },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Yönetim Paneli" parent="Yönetim" parentHref="/admin" />

      {/* Ana KPI */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          const card = (
            <Card className={k.href ? "h-full transition-colors hover:border-primary/50" : "h-full"}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">{k.label}</CardTitle>
                <Icon className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent><div className={`text-2xl font-bold ${k.accent ?? ""}`}>{k.value}</div><div className="mt-0.5 text-xs text-muted-foreground">{k.sub}</div></CardContent>
            </Card>
          );
          return k.href ? <Link key={k.label} href={k.href}>{card}</Link> : <div key={k.label}>{card}</div>;
        })}
      </div>

      {/* İkincil sayaçlar */}
      <div className="grid gap-4 sm:grid-cols-3">
        {mini.map((m) => {
          const Icon = m.icon;
          return (
            <Card key={m.label}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="flex size-10 items-center justify-center rounded-lg bg-muted"><Icon className="size-5 text-muted-foreground" /></div>
                <div><div className="text-xl font-bold tabular-nums">{m.value.toLocaleString("tr-TR")}</div><div className="text-xs text-muted-foreground">{m.label}</div></div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Son müşteriler */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Building2 className="size-4" /> Son Müşteriler</CardTitle>
            <Link href="/admin/tenants" className="text-xs text-primary hover:underline">Tümü</Link>
          </CardHeader>
          <CardContent className="divide-y p-0">
            {s.recentTenants.length === 0 ? <p className="px-6 py-6 text-center text-sm text-muted-foreground">Henüz müşteri yok.</p> : s.recentTenants.map((t) => (
              <Link key={t.id} href={`/admin/tenants/${t.id}`} className="flex items-center justify-between gap-2 px-6 py-2.5 hover:bg-accent/40">
                <div className="min-w-0"><div className="truncate font-medium">{t.name}</div><div className="text-xs text-muted-foreground">{t.packageName ?? "Paketsiz"} · {new Date(t.createdAt).toLocaleDateString("tr-TR")}</div></div>
                {statusBadge[t.status] ?? <Badge variant="secondary">{t.status}</Badge>}
              </Link>
            ))}
          </CardContent>
        </Card>

        {/* Hızlı erişim */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Activity className="size-4" /> Hızlı Erişim</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2">
              {links.map((l) => {
                const Icon = l.icon;
                return <Link key={l.href} href={l.href} className="flex items-center gap-2 rounded-md border p-2.5 text-sm transition-colors hover:bg-accent/50"><Icon className="size-4 text-muted-foreground" /> {l.label}</Link>;
              })}
            </div>
            <Link href="/admin/queues" className="mt-3 flex items-center justify-between rounded-md border border-primary/30 bg-primary/5 p-2.5 text-sm hover:bg-primary/10">
              <span className="flex items-center gap-2"><Timer className="size-4 text-primary" /> Sistem Durumu (Mobese)</span>
              <ArrowRight className="size-4 text-primary" />
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
