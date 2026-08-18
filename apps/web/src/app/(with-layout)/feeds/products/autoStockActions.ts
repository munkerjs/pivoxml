"use server";
import { getAutoStockSetting, updateAutoStockSetting, revertAutoStockForTenant, type AutoStockSetting } from "@velocity/db";
import { currentTenantId } from "@/lib/tenant";
import { runAutoStockToPendingCapped } from "@/lib/msc/autoStock";
import { revalidatePath } from "next/cache";

export async function getAutoStock(): Promise<AutoStockSetting | null> {
  const tid = await currentTenantId();
  if (!tid) return null;
  return getAutoStockSetting(tid);
}

/** Ayarı kaydeder ve geçişe göre otomatik aktarım/geri-alma tetikler:
 *  - kapalı→açık veya koşul değişikliği: uygun ürünleri (web isteğini bloklamamak için ≤10k) hemen aktar; kalanı feed turları kademeli getirir.
 *  - açık→kapalı: yalnız otomatik aktarılan + canlı yayını olmayan kartları havuza geri al. */
export async function saveAutoStock(patch: Partial<AutoStockSetting>): Promise<{ ok: boolean; setting?: AutoStockSetting; converted?: number; capped?: boolean; reverted?: number; error?: string }> {
  const tid = await currentTenantId();
  if (!tid) return { ok: false, error: "Oturum bulunamadı." };
  const prev = await getAutoStockSetting(tid);
  const setting = await updateAutoStockSetting(tid, patch);
  const justEnabled = !prev.enabled && setting.enabled;
  const justDisabled = prev.enabled && !setting.enabled;
  const condsChanged = prev.minStock !== setting.minStock || prev.minPrice !== setting.minPrice || prev.requireImage !== setting.requireImage || prev.requireCategory !== setting.requireCategory;

  let converted = 0, reverted = 0, capped = false;
  try {
    if (justDisabled) {
      const r = await revertAutoStockForTenant(tid);
      reverted = r.reverted;
    } else if (setting.enabled && (justEnabled || condsChanged)) {
      const r = await runAutoStockToPendingCapped(tid, 10_000);
      converted = r.created; capped = r.capped;
    }
  } catch (e) {
    revalidatePath("/feeds/products");
    return { ok: true, setting, converted, reverted, capped, error: `Ayar kaydedildi, ancak otomatik aktarım/geri-alma sırasında hata oluştu: ${(e as Error).message}` };
  }
  revalidatePath("/feeds/products");
  return { ok: true, setting, converted, reverted, capped };
}
