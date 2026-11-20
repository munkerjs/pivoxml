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
export const VELOCITY_THEME_VERSION = "1.9.0";
export const VELOCITY_THEME_NAME = "Velocity Storefront";

/** Velocity companion EKLENTİSİ — kendini SaaS zip'inden güncelleyebilir (bkz. VST_Provision /self-update). */
export const VELOCITY_PLUGIN_SLUG = "velocity-storefront";
export const VELOCITY_PLUGIN_VERSION = "0.74.0";

/** Pivomart teması (Woodmart + Elementor yerine hafif tema; kaynak wordpress/pivomart). ZIP: `bash scripts/build-pivomart.sh`
 *  → apps/web/public/wp/pivomart-<sürüm>.zip. Sürüm theme/pivomart/style.css ile AYNI olmalı (betik denetler). */
export const PIVOMART_THEME_SLUG = "pivomart";
export const PIVOMART_THEME_VERSION = "0.2.41";

/** PivoAffiliate: affiliate inceleme (blog) teması — ≥1.0.0 KENDİ BAŞINA çalışan ana tema (Pivomart gerekmez; kaynak
 *  wordpress/pivoaffiliate). ZIP: `bash scripts/build-pivoaffiliate.sh` → apps/web/public/wp/pivoaffiliate-<sürüm>.zip.
 *  Sürüm style.css + functions.php PA_VERSION ile AYNI olmalı (betik denetler). Uzaktan yönetim eklenti ≥0.71.0 `/pivoaffiliate/*`. */
export const PIVOAFFILIATE_THEME_SLUG = "pivoaffiliate";
export const PIVOAFFILIATE_THEME_VERSION = "1.7.0";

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

/** Pivomart temasının indirilebilir ZIP adresi (Site > Tasarım > Pivomart kur/güncelle). */
export function pivomartZipUrl(): string | null {
  const base = appHttpsBase();
  return base ? `${base}/wp/pivomart-${PIVOMART_THEME_VERSION}.zip` : null;
}

/** PivoAffiliate temasının indirilebilir ZIP adresi (Mağaza Kurucu affiliate modu kurar). */
export function pivoaffiliateZipUrl(): string | null {
  const base = appHttpsBase();
  return base ? `${base}/wp/pivoaffiliate-${PIVOAFFILIATE_THEME_VERSION}.zip` : null;
}

/** Eklentinin indirilebilir ZIP adresi (tema ile aynı mantık) — /self-update için. */
export function velocityPluginZipUrl(): string | null {
  const base = appHttpsBase();
  return base ? `${base}/wp/velocity-storefront-${VELOCITY_PLUGIN_VERSION}.zip` : null;
}
