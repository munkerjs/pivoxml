import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { countAllMscIds, getPlatformSettings, getTenantPortalAccess } from "@velocity/db";
import { ttlCached } from "@/lib/ttlCache";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { getTenantSubscriptionState } from "@/lib/subscription";
import { resolveUiPrefs } from "@/lib/uiPrefs";
import { AppShell } from "@/components/layout/app-shell";
import { AppShellV2 } from "@/components/layout/app-shell-v2";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { resolveOnboarding } from "@/lib/onboarding";
import { ActivityPing } from "@/components/layout/ActivityPing";
import { SupplierSuggestionNotifier } from "./msc/SupplierSuggestions";

export default async function WithLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  const isAdmin = (session?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin;
  const impersonatedBy = (session?.user as { impersonatedBy?: string } | undefined)?.impersonatedBy ?? null;
  let graceBanner: { daysLeft: number } | null = null;
  if (!isAdmin) {
    const { tenantId, step } = await resolveOnboarding();
    if (tenantId && step !== "done") {
      redirect(step === "company" ? "/onboarding/company" : "/onboarding/packages");
    }
    // Abonelik yaşam döngüsü: dönem dolmuş + grace bitmiş → panel KİLİTLİ, yalnız yenileme ekranı.
    // (Yönetici paket atarsa yeni dönem başlar ve kilit kendiliğinden kalkar.)
    const subState = await getTenantSubscriptionState();
    if (subState?.state === "suspended") {
      // Askıya alınmış hesap: panele hiç girmesin. Redirect yerine inline mesaj (login'e redirect
      // döngü açardı: login → session var → dashboard → layout → suspended → ...).
      return (
        <div className="flex min-h-screen items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-destructive/30 bg-destructive/5 p-8 text-center">
            <AlertTriangle className="mx-auto mb-3 size-8 text-destructive" />
            <h1 className="mb-2 text-lg font-semibold">Hesabınız askıya alındı</h1>
            <p className="text-sm text-muted-foreground">Bu hesaba erişim geçici olarak durduruldu. Destek ekibiyle iletişime geçin.</p>
            <Link href="/api/auth/signout" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">Çıkış yap</Link>
          </div>
        </div>
      );
    }
    if (subState?.state === "locked") redirect("/renew");
    if (subState?.state === "grace") graceBanner = { daysLeft: subState.graceDaysLeft };
  }
  // Menü rozeti: İşlem Bekleyenler'deki (yayında olmayan) ürün sayısı. Her sayfa geçişinde koştuğu için yalnız SAYIM
  // (eskiden bir sayfalık liste sorgusunun tamamı: ~400 ms) ve 30 sn önbellek. Bağımsız sorgular paralel.
  const tid = await currentTenantId();
  const [pending, portalEnabled, s] = await Promise.all([
    tid ? ttlCached(`msc-pending:${tid}`, 30_000, () => countAllMscIds(tid, { sold: "no" })) : Promise.resolve(0),
    tid ? getTenantPortalAccess(tid).then((r) => r.enabled) : Promise.resolve(false),
    // Marka: sidebar'da logo (varsa) yoksa site adı; sekme başlığı da "Sayfa | SiteAdı" olur.
    getPlatformSettings().catch(() => null),
  ]);
  const brand = { name: s?.siteName || "Velocity", logoUrl: s?.logoUrl ?? null };
  // Tasarım sürümü: v2 (PivoSEO deseni) cookie ile seçilir; sayfalar iki kabukta da aynı.
  const prefs = await resolveUiPrefs();
  const Shell = prefs.v2 ? AppShellV2 : AppShell;
  const density = prefs.comfortable ? "comfortable" as const : "compact" as const;
  return (
    <Shell navCounts={{ "/msc": pending }} brand={brand} portalEnabled={portalEnabled} density={density}>
      <ActivityPing />
      {tid && <SupplierSuggestionNotifier />}
      {impersonatedBy && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <AlertTriangle className="size-4 shrink-0 text-amber-600" />
          <span><strong>Müşteri görünümündesiniz.</strong> {session?.user?.email} hesabında geziyorsunuz ({impersonatedBy} olarak). Bitirmek için çıkış yapıp admin hesabınızla girin.</span>
          <Link href="/api/auth/signout" className="ml-auto rounded-md border border-amber-600 px-3 py-1.5 font-medium text-amber-700 hover:bg-amber-500/10 dark:text-amber-400">Oturumu Kapat</Link>
        </div>
      )}
      {graceBanner && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          <AlertTriangle className="size-4 shrink-0 text-destructive" />
          <span><strong>Paket süreniz doldu.</strong> Panel erişiminiz {graceBanner.daysLeft} gün daha açık kalacak — kesinti yaşamamak için paketinizi yenileyin.</span>
          <Link href="/renew" className="ml-auto rounded-md bg-destructive px-3 py-1.5 font-medium text-destructive-foreground hover:opacity-90">Paketi Yenile</Link>
        </div>
      )}
      {children}
    </Shell>
  );
}
