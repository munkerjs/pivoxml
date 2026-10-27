// Marka kiti varyasyonları — Velocity'de hazır palet + şablon stilleri. Kullanıcı site başına seçer/özelleştirir.
// Seçilen palet, plugin'e (velocity/v1/settings brand_kit) push edilir → ön yüzde CSS değişkeni (--vst-accent vb.).

export interface BrandPalette {
  id: string;
  name: string;
  accent: string;   // vurgu (butonlar, rozetler, --vst-accent)
  primary: string;  // koyu birincil (başlık/metin vurgu)
  bg: string;       // sayfa arka planı
  text: string;     // gövde metni
}

export const BRAND_PALETTES: BrandPalette[] = [
  { id: "amber", name: "Sıcak Kum", accent: "#b0885f", primary: "#3d2f24", bg: "#fbf8f4", text: "#222222" },
  { id: "rose", name: "Gül & Krem", accent: "#c25d78", primary: "#4a2530", bg: "#fdf7f8", text: "#2a2126" },
  { id: "emerald", name: "Zümrüt", accent: "#0f9d75", primary: "#0b3d2e", bg: "#f4faf7", text: "#1c2620" },
  { id: "ocean", name: "Okyanus", accent: "#2b6cb0", primary: "#12314f", bg: "#f5f8fc", text: "#1a2530" },
  { id: "violet", name: "Menekşe", accent: "#7c5cbf", primary: "#332356", bg: "#f8f6fd", text: "#241f33" },
  { id: "noir", name: "Siyah & Altın", accent: "#c9a227", primary: "#111111", bg: "#faf9f6", text: "#1a1a1a" },
];

export interface TemplateStyle { id: string; name: string; hint: string }
export const TEMPLATE_STYLES: TemplateStyle[] = [
  { id: "modern", name: "Modern", hint: "Geniş boşluk, yuvarlak köşeler, hafif gölge" },
  { id: "minimal", name: "Minimal", hint: "Sade, çizgisel, düz renkler" },
  { id: "bold", name: "İddialı", hint: "Kalın tipografi, yüksek kontrast, büyük hero" },
];

/** Bir sitede saklanan marka kiti seçimi (channels.settings.brandKit ile aynı). */
export interface BrandKit {
  kitId?: string;    // seçili palet id (BRAND_PALETTES)
  template?: string; // seçili şablon stili (TEMPLATE_STYLES)
  accent?: string;   // özelleştirilmiş renkler (paleti ezer)
  primary?: string;
  bg?: string;
  text?: string;
  /** Google Fonts aile adları (başlık/gövde) — tema tüm sitede kullanır. Boş = değiştirme. */
  headingFont?: string;
  bodyFont?: string;
}

export function paletteById(id?: string): BrandPalette | undefined {
  return id ? BRAND_PALETTES.find((p) => p.id === id) : undefined;
}

/** Kit → plugin'e gönderilecek somut renkler (özelleştirme > palet). */
export function resolveKitColors(kit: BrandKit | undefined): { accent: string; primary: string; bg: string; text: string } {
  const base = paletteById(kit?.kitId) ?? BRAND_PALETTES[0];
  return {
    accent: kit?.accent || base.accent,
    primary: kit?.primary || base.primary,
    bg: kit?.bg || base.bg,
    text: kit?.text || base.text,
  };
}
