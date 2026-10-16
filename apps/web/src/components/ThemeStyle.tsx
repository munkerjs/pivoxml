import { getCachedSettings } from "@/lib/settings-cache";
import { themeCss } from "@/lib/theme";
import { THEME_V2_DEFAULT, sanitizeThemeV2, themeV2Css } from "@/lib/themeV2";

/** Platform teması: klasik arayüz renkleri (v1) + yeni tasarım (v2) teması. v2 bloğu ayrı <style> — admin canlı önizlemesi onu değiştirir. */
export async function ThemeStyle() {
  let primary = "#4f46e5";
  let secondary = "#64748b";
  let v2 = THEME_V2_DEFAULT;
  try {
    const s = await getCachedSettings();
    primary = s.themePrimary;
    secondary = s.themeSecondary;
    v2 = sanitizeThemeV2(s.themeV2);
  } catch {
    // DB hazır değilse varsayılanlarla devam et
  }
  return (
    <>
      <style id="velocity-theme" dangerouslySetInnerHTML={{ __html: themeCss(primary, secondary) }} />
      <style id="velocity-theme-v2" dangerouslySetInnerHTML={{ __html: themeV2Css(v2) }} />
    </>
  );
}
