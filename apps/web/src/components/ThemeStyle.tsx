import { getCachedSettings } from "@/lib/settings-cache";
import { themeCss } from "@/lib/theme";

export async function ThemeStyle() {
  let primary = "#4f46e5";
  let secondary = "#64748b";
  try {
    const s = await getCachedSettings();
    primary = s.themePrimary;
    secondary = s.themeSecondary;
  } catch {
    // DB hazır değilse varsayılanlarla devam et
  }
  return <style id="velocity-theme" dangerouslySetInnerHTML={{ __html: themeCss(primary, secondary) }} />;
}
