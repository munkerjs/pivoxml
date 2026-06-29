import { auth } from "@/auth";
import { getActiveSubscription, getLatestSubscription, getCompanyProfile } from "@velocity/db";

export type OnboardingStep = "packages" | "summary" | "payment" | "company" | "done";

interface Membership { tenantId: string; tenantSlug: string; role: string }

/** Aktif kullanıcının onboarding adımını döndürür. */
export async function resolveOnboarding(): Promise<{ tenantId: string | null; step: OnboardingStep }> {
  const session = await auth();
  const memberships = ((session?.user as { memberships?: Membership[] } | undefined)?.memberships) ?? [];
  const tenantId = memberships[0]?.tenantId ?? null;
  if (!tenantId) return { tenantId: null, step: "packages" };

  const active = await getActiveSubscription(tenantId);
  if (active) {
    const company = await getCompanyProfile(tenantId);
    return { tenantId, step: company ? "done" : "company" };
  }
  const latest = await getLatestSubscription(tenantId);
  if (latest && latest.status === "pending_payment") return { tenantId, step: "payment" };
  return { tenantId, step: "packages" };
}
