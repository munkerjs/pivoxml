// Kullanıcının arayüz tercihleri (cookie) + platform varsayılanı (Yönetim > Tema): cookie yoksa platform varsayılanı geçerli.
import { cookies } from "next/headers";
import { getCachedSettings } from "@/lib/settings-cache";
import { THEME_V2_DEFAULT, sanitizeThemeV2, type ThemeV2 } from "@/lib/themeV2";

export async function resolveUiPrefs(): Promise<{ v2: boolean; comfortable: boolean; theme: ThemeV2 }> {
  const ck = await cookies();
  let theme = THEME_V2_DEFAULT;
  try { theme = sanitizeThemeV2((await getCachedSettings()).themeV2); } catch { /* DB yoksa varsayılan */ }
  const ui = ck.get("ui_version")?.value;
  const dens = ck.get("ui_density")?.value;
  return {
    v2: ui ? ui === "v2" : theme.defaultUi === "v2",
    comfortable: dens ? dens === "comfortable" : theme.density === "comfortable",
    theme,
  };
}
