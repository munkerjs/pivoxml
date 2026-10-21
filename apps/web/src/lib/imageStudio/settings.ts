// Görsel Stüdyosu ayarları (saf — istemci de import eder; sharp/node YOK).
export type StudioAlign = "center" | "bottom";
export type StudioFormat = "webp" | "jpeg";
export type StudioMode = "fill" | "proportional";

export interface StudioSettings {
  width: number; height: number;
  /** Ürünün kutu içinde kaplayacağı oran (0.5–0.98): uzun kenar tuvalin bu oranına oturur. */
  fill: number;
  align: StudioAlign;
  format: StudioFormat;
  /** 40–95 */
  quality: number;
  /** "fill" = herkes aynı doluluk (önerilen) · "proportional" = gerçek ölçüye göre (scale ile). */
  mode: StudioMode;
  /** Beyaz olmayan zeminde arka planı sil (fal.ai anahtarı gerekir). */
  removeBackground: boolean;
}

export const DEFAULT_STUDIO: StudioSettings = {
  width: 1000, height: 1000, fill: 0.85, align: "center", format: "webp", quality: 82, mode: "fill", removeBackground: true,
};

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** İstemciden gelen ayarları güvenli aralıklara çek. */
export function sanitizeStudio(x: Partial<StudioSettings> | null | undefined): StudioSettings {
  const s = { ...DEFAULT_STUDIO, ...(x ?? {}) };
  return {
    width: Math.round(clamp(Number(s.width) || DEFAULT_STUDIO.width, 200, 4000)),
    height: Math.round(clamp(Number(s.height) || DEFAULT_STUDIO.height, 200, 4000)),
    fill: clamp(Number(s.fill) || DEFAULT_STUDIO.fill, 0.5, 0.98),
    align: s.align === "bottom" ? "bottom" : "center",
    format: s.format === "jpeg" ? "jpeg" : "webp",
    quality: Math.round(clamp(Number(s.quality) || DEFAULT_STUDIO.quality, 40, 95)),
    mode: s.mode === "proportional" ? "proportional" : "fill",
    removeBackground: s.removeBackground !== false,
  };
}

