import type { ReactNode } from "react";
import { tenantHasModule, MODULES, type ModuleKey } from "@velocity/db";
import { auth } from "@/auth";
import { currentTenantId } from "@/lib/tenant";
import { ModuleLocked } from "@/components/layout/ModuleLocked";

/**
 * Sayfa girişinde paket modülü denetimi. Modül aktif pakette YOKSA kilit ekranı (ReactNode),
 * varsa null döner. Kullanım (server component page başında):
 *   const locked = await requireModule("blog"); if (locked) return locked;
 *
 * Platform admini her modülü görür (bypass). Impersonation'da isPlatformAdmin auth'ta
 * TAŞINMADIĞI için (bkz. auth.ts) admin, müşteri görünümündeyken gerçek kısıtı görür.
 * tenantHasModule fail-closed'dır: aktif abonelik yoksa false → kilit; ancak "none"/"locked"
 * yaşam döngüsü zaten layout tarafından (onboarding/renew) ele alınır.
 */
export async function requireModule(key: ModuleKey): Promise<ReactNode | null> {
  const session = await auth();
  if ((session?.user as { isPlatformAdmin?: boolean } | undefined)?.isPlatformAdmin) return null;
  const tid = await currentTenantId();
  if (!tid) return null; // oturum/tenant yoksa layout + login yönlendirir
  if (await tenantHasModule(tid, key)) return null;
  const label = MODULES.find((m) => m.key === key)?.label ?? "Bu modül";
  return <ModuleLocked moduleLabel={label} />;
}
