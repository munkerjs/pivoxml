import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { auth } from "@/auth";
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
  return <AppShell>{children}</AppShell>;
}
