import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { listMasterStockCardsPage } from "@velocity/db";
import { AppShell } from "@/components/layout/app-shell";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { resolveOnboarding } from "@/lib/onboarding";

export default async function WithLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  const isAdmin = (session?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin;
  if (!isAdmin) {
    const { tenantId, step } = await resolveOnboarding();
    if (tenantId && step !== "done") {
      redirect(step === "company" ? "/onboarding/company" : "/onboarding/packages");
    }
  }
  // Menü rozeti: İşlem Bekleyenler'deki (yayında olmayan) ürün sayısı.
  const tid = await currentTenantId();
  const pending = tid ? (await listMasterStockCardsPage(tid, { pageIndex: 0, pageSize: 1, filters: { sold: "no" } })).total : 0;
  return <AppShell navCounts={{ "/msc": pending }}>{children}</AppShell>;
}
