import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { listMasterStockCardsPage, getPlatformSettings, getTenantPortalAccess } from "@velocity/db";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { getTenantSubscriptionState } from "@/lib/subscription";
import { AppShell } from "@/components/layout/app-shell";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { resolveOnboarding } from "@/lib/onboarding";

export default async function WithLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  const isAdmin = (session?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin;
  let graceBanner: { daysLeft: number } | null = null;
  if (!isAdmin) {
    const { tenantId, step } = await resolveOnboarding();
    if (tenantId && step !== "done") {
      redirect(step === "company" ? "/onboarding/company" : "/onboarding/packages");
    }
    // Abonelik yaşam döngüsü: dönem dolmuş + grace bitmiş → panel KİLİTLİ, yalnız yenileme ekranı.
    // (Yönetici paket atarsa yeni dönem başlar ve kilit kendiliğinden kalkar.)
    const subState = await getTenantSubscriptionState();
    if (subState?.state === "locked") redirect("/renew");
    if (subState?.state === "grace") graceBanner = { daysLeft: subState.graceDaysLeft };
  }
  // Menü rozeti: İşlem Bekleyenler'deki (yayında olmayan) ürün sayısı.
  const tid = await currentTenantId();
  const pending = tid ? (await listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { sold: "no" } })).total : 0;
  const portalEnabled = tid ? (await getTenantPortalAccess(tid)).enabled : false;
  // Marka: sidebar'da logo (varsa) yoksa site adı; sekme başlığı da "Sayfa | SiteAdı" olur.
  const s = await getPlatformSettings().catch(() => null);
  const brand = { name: s?.siteName || "Velocity", logoUrl: s?.logoUrl ?? null };
  return (
    <AppShell navCounts={{ "/msc": pending }} brand={brand} portalEnabled={portalEnabled}>
      {graceBanner && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          <AlertTriangle className="size-4 shrink-0 text-destructive" />
          <span><strong>Paket süreniz doldu.</strong> Panel erişiminiz {graceBanner.daysLeft} gün daha açık kalacak — kesinti yaşamamak için paketinizi yenileyin.</span>
          <Link href="/renew" className="ml-auto rounded-md bg-destructive px-3 py-1.5 font-medium text-destructive-foreground hover:opacity-90">Paketi Yenile</Link>
        </div>
      )}
      {children}
    </AppShell>
  );
}
