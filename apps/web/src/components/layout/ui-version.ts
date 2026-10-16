// Panel tasarım sürümü (v1 = mevcut, v2 = PivoSEO deseni). Tercih cookie'de: sunucu ilk boyamada okur
// (titreme yok), kullanıcı topbar'dan değiştirir.
export const UI_COOKIE = "ui_version";
export type UiVersion = "v1" | "v2";
export function switchUi(v: UiVersion): void {
  document.cookie = `${UI_COOKIE}=${v}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  window.location.reload();
}

/** v2 yoğunluğu: sıkı (varsayılan) / rahat. */
export const DENSITY_COOKIE = "ui_density";
export function switchDensity(d: "compact" | "comfortable"): void {
  document.cookie = `${DENSITY_COOKIE}=${d}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  window.location.reload();
}
