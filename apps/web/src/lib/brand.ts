// Site markası: Genel Ayarlar'daki Site Adı + Logo her yüzeye (public/auth/panel) buradan yayılır.
import { getCachedSettings } from "@/lib/settings-cache";

export interface SiteBrand { name: string; logoUrl: string | null }

export async function getSiteBrand(): Promise<SiteBrand> {
  const s = await getCachedSettings().catch(() => null);
  return { name: s?.siteName || "Velocity", logoUrl: s?.logoUrl ?? null };
}
