// Abonelik yaşam döngüsü yardımcıları (web katmanı).
import { getPlatformSettings, getSubscriptionState, getCompanyProfile, type SubscriptionState } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";

/** Aktif tenant'ın abonelik durumu (grace süresi platform ayarından). */
export async function getTenantSubscriptionState(): Promise<SubscriptionState | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  const s = await getPlatformSettings();
  return getSubscriptionState(tid, s.gracePeriodDays ?? 7);
}

/** Ödeme sonrası hedef: şirket bilgisi zaten girildiyse (yenileme/yükseltme) panele, yoksa şirket adımına. */
export async function postPaymentTarget(tenantId: string): Promise<string> {
  const company = await getCompanyProfile(tenantId).catch(() => null);
  return company ? "/dashboard" : "/onboarding/company";
}
