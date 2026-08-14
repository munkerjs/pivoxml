/**
 * Velocity Storefront TEMASI — kurulum sabitleri.
 *
 * Tema wordpress.org'da değildir; hedef siteye kendi sunucumuzdaki ZIP'ten kurulur:
 * `wordpress/velocity-theme/build.sh` zip'i `apps/web/public/wp/` altına da yazar, Next statik
 * olarak servis eder, eklentinin /provision ucu bu URL'i indirip kurar (bkz. VST_Provision).
 *
 * SÜRÜM burada ve `wordpress/velocity-theme/style.css`'te AYNI olmalı — build.sh uyuşmazlıkta durur.
 * Sürüm eklentiye de gönderilir: hedef sitede kurulu sürüm >= ise indirme yapılmaz (idempotent).
 */
export const VELOCITY_THEME_SLUG = "velocity-theme";
export const VELOCITY_THEME_VERSION = "1.7.28";
export const VELOCITY_THEME_NAME = "Velocity Storefront";

/** Velocity companion EKLENTİSİ — kendini SaaS zip'inden güncelleyebilir (bkz. VST_Provision /self-update). */
export const VELOCITY_PLUGIN_SLUG = "velocity-storefront";
export const VELOCITY_PLUGIN_VERSION = "0.51.16";

/** Sihirbazdaki tema seçimi. */
export type StoreThemeChoice = "velocity" | "astra";

/** Uygulamanın herkese açık https tabanı (yoksa/https değilse null → çağıran atlar/Astra'ya düşer). */
function appHttpsBase(): string | null {
  const base = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || process.env.BASE_URL || "").trim().replace(/\/+$/, "");
  return /^https:\/\//i.test(base) ? base : null;
}

/**
 * Temanın indirilebilir ZIP adresi. WordPress bu URL'i SUNUCUDAN indirir → herkese açık ve
 * https olmalı (eklenti http'yi reddeder). Uygulama adresi yoksa/https değilse null döner;
 * çağıran Astra'ya düşer (lokal geliştirmede tema kurulumu bu yüzden atlanır).
 */
export function velocityThemeZipUrl(): string | null {
  const base = appHttpsBase();
  return base ? `${base}/wp/velocity-theme-${VELOCITY_THEME_VERSION}.zip` : null;
}

/** Eklentinin indirilebilir ZIP adresi (tema ile aynı mantık) — /self-update için. */
export function velocityPluginZipUrl(): string | null {
  const base = appHttpsBase();
  return base ? `${base}/wp/velocity-storefront-${VELOCITY_PLUGIN_VERSION}.zip` : null;
}
