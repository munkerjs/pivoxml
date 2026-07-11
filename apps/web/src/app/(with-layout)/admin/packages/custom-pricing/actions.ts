"use server";
import { revalidatePath } from "next/cache";
import { getCustomPricing, setCustomPricing, type CustomPricingConfig } from "@velocity/db";
import { requirePlatformAdmin } from "@/lib/adminGuard";

export async function loadCustomPricingAction(): Promise<CustomPricingConfig> {
  await requirePlatformAdmin();
  return getCustomPricing();
}

export async function saveCustomPricingAction(cfg: CustomPricingConfig): Promise<{ ok: boolean; error?: string }> {
  await requirePlatformAdmin();
  try {
    // Sayısal alanları sunucuda temizle (negatif/NaN girilmesin).
    const clean: CustomPricingConfig = {
      enabled: !!cfg.enabled,
      baseFeeTry: Math.max(0, Number(cfg.baseFeeTry) || 0),
      yearlyDiscountPct: Math.min(90, Math.max(0, Number(cfg.yearlyDiscountPct) || 0)),
      dims: (cfg.dims ?? []).map((d) => ({
        ...d,
        blockSize: Math.max(1, Math.round(Number(d.blockSize) || 1)),
        priceTry: Math.max(0, Number(d.priceTry) || 0),
        min: Math.max(0, Math.round(Number(d.min) || 0)),
        max: Math.max(1, Math.round(Number(d.max) || 1)),
        step: Math.max(1, Math.round(Number(d.step) || 1)),
        def: Math.max(0, Math.round(Number(d.def) || 0)),
        enabled: !!d.enabled,
      })),
      modules: (cfg.modules ?? []).map((m) => ({
        ...m,
        mode: (["core", "optional", "off"].includes(m.mode) ? m.mode : "optional") as "core" | "optional" | "off",
        priceTry: Math.max(0, Number(m.priceTry) || 0),
        defaultOn: !!m.defaultOn,
      })),
    };
    await setCustomPricing(clean);
    revalidatePath("/admin/packages/custom-pricing");
    revalidatePath("/fiyatlandirma");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
