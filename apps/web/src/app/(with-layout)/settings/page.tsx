// Hesap Merkezi (topbar > Ayarlar): profil, güvenlik, iletişim/bildirim, fatura, abonelik, satın alımlar, hesap silme.
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import {
  getDb, schema, getCompanyProfile, listOrdersForTenant, listActivePackages, priceForCycle,
  getTryRate, convertUsdToTry, listMyNotificationsPage,
} from "@velocity/db";
import { currentTenantId, currentUserId } from "@/lib/tenant";
import { getTenantSubscriptionState } from "@/lib/subscription";
import PageHeader from "@/components/layout/PageHeader";
import { AccountTabs, type UpgradeOption } from "./AccountTabs";
import { getCommercialConsentAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Ayarlar" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const [tid, uid] = await Promise.all([currentTenantId(), currentUserId()]);
  if (!tid || !uid) redirect("/login");

  const [user, company, subState, orders, consent, notifs] = await Promise.all([
    getDb().query.users.findFirst({ where: eq(schema.users.id, uid) }),
    getCompanyProfile(tid).catch(() => null),
    getTenantSubscriptionState(),
    listOrdersForTenant(tid),
    getCommercialConsentAction(),
    listMyNotificationsPage(tid, uid, 0, 15),
  ]);

  // Yükseltme seçenekleri: aynı döngüde toplam fiyatı mevcut paketten YÜKSEK aktif paketler +
  // kalan güne oranlı fark (startUpgradePayment ile aynı formül — fiyat yine sunucuda doğrulanır).
  let upgrades: UpgradeOption[] = [];
  if (subState?.sub && subState.state === "active") {
    const cycle = subState.sub.billingCycle;
    const periodDays = cycle === "yearly" ? 365 : 30;
    const remaining = Math.min(Math.max(subState.remainingDays, 0), periodDays);
    let rate = 0;
    try { rate = (await getTryRate()).rate; } catch { rate = 0; }
    const pkgs = await listActivePackages();
    const cur = pkgs.find((p) => p.id === subState.sub!.packageId);
    const curUsd = cur ? priceForCycle(cur, cycle).effectiveTotalUsd : Number(subState.sub.priceUsd);
    upgrades = pkgs
      .filter((p) => p.id !== subState.sub!.packageId)
      .map((p) => {
        const diffUsd = (priceForCycle(p, cycle).effectiveTotalUsd - curUsd) * (remaining / periodDays);
        return { id: p.id, name: p.name, diffTry: rate ? convertUsdToTry(diffUsd, rate) : null, diffUsd };
      })
      .filter((u) => u.diffUsd > 0)
      .sort((a, b) => a.diffUsd - b.diffUsd);
  }

  return (
    <div>
      <PageHeader title="Ayarlar" parent="Kontrol Paneli" parentHref="/dashboard" />
      <AccountTabs
        initialTab={tab}
        user={{ name: user?.name ?? "", email: user?.email ?? "", phone: user?.phone ?? "" }}
        company={company ? {
          legalName: company.legalName ?? "", taxOffice: company.taxOffice ?? "", taxNumber: company.taxNumber ?? "",
          website: company.website ?? "", billingAddress: company.billingAddress ?? "", city: company.city ?? "",
          district: company.district ?? "", postalCode: company.postalCode ?? "", phone: company.phone ?? "", email: company.email ?? "",
        } : null}
        commercialConsent={consent}
        subState={subState ? {
          state: subState.state, packageName: subState.sub?.packageName ?? null,
          cycle: subState.sub?.billingCycle ?? null, remainingDays: subState.remainingDays,
          graceDaysLeft: subState.graceDaysLeft,
          periodEnd: subState.sub?.currentPeriodEnd ? new Date(subState.sub.currentPeriodEnd).toLocaleDateString("tr-TR") : null,
        } : null}
        upgrades={upgrades}
        orders={orders.map((o) => ({
          id: o.id, date: new Date(o.createdAt).toLocaleString("tr-TR"), packageName: o.packageName,
          cycle: o.billingCycle, amountTry: o.amountTry, status: o.status, provider: o.provider,
          isUpgrade: (o.raw as { type?: string } | null)?.type === "upgrade",
        }))}
        notifications={notifs.rows.map((n) => ({ id: n.id, title: n.title, body: n.body ?? "", level: n.level, date: new Date(n.createdAt).toLocaleString("tr-TR"), read: n.read }))}
      />
    </div>
  );
}
