// Panel v2 (yeni tasarım) platform teması — saf, istemci de import eder (admin canlı önizleme).
// Yönetim > Genel Ayarlar > Tema'da seçilir, platform_settings.theme_v2'de (jsonb) saklanır; ThemeStyle sunucuda CSS'e çevirir.
// Temel v2 paleti ui-v2.css'te; burada yalnız marka/vurgu türevleri + üst çubuk/kenar menü/zemin + yazı/köşe ezilir.

export type ThemeMode = "light" | "dark" | "system";
export interface ThemeV2 {
  /** Vurgu (marka) rengi: aktif menü çizgisi, rozetler, logo, odak. */
  accent: string;
  /** Birincil buton: marka renginden türet / nötr siyah / özel renk. */
  ctaMode: "accent" | "neutral" | "custom";
  cta: string;
  link: string;
  topbar: "navy" | "black" | "accent" | "light";
  sidebar: "blue" | "neutral" | "white" | "accent";
  canvas: "gray" | "white";
  font: "inter" | "manrope" | "plex" | "nunito" | "system";
  radius: number;
  density: "compact" | "comfortable";
  mode: ThemeMode;
  defaultUi: "v1" | "v2";
}

export const THEME_V2_DEFAULT: ThemeV2 = {
  accent: "#ff7a1a", ctaMode: "accent", cta: "#cf4a0a", link: "#1a64d6", topbar: "navy", sidebar: "blue", canvas: "gray",
  font: "inter", radius: 6, density: "compact", mode: "light", defaultUi: "v1",
};

export const ACCENT_PRESETS: { hex: string; label: string }[] = [
  { hex: "#ff7a1a", label: "Turuncu (varsayılan)" }, { hex: "#e11d48", label: "Kırmızı" }, { hex: "#db2777", label: "Pembe" },
  { hex: "#7c3aed", label: "Mor" }, { hex: "#2563eb", label: "Mavi" }, { hex: "#0891b2", label: "Camgöbeği" },
  { hex: "#0d9488", label: "Deniz yeşili" }, { hex: "#16a34a", label: "Yeşil" }, { hex: "#475569", label: "Arduvaz" }, { hex: "#18181b", label: "Siyah" },
];
export const LINK_PRESETS: { hex: string; label: string }[] = [
  { hex: "#1a64d6", label: "Mavi (varsayılan)" }, { hex: "#4f46e5", label: "Çivit" }, { hex: "#7c3aed", label: "Mor" }, { hex: "#0f766e", label: "Deniz yeşili" }, { hex: "#18181b", label: "Siyah" },
];
export const FONT_OPTIONS: { value: ThemeV2["font"]; label: string; stack: string }[] = [
  { value: "inter", label: "Inter · modern ve okunaklı", stack: "var(--font-inter), ui-sans-serif, system-ui, sans-serif" },
  { value: "manrope", label: "Manrope · yumuşak, geometrik", stack: "var(--font-manrope), ui-sans-serif, system-ui, sans-serif" },
  { value: "plex", label: "IBM Plex Sans · teknik, net", stack: "var(--font-plex), ui-sans-serif, system-ui, sans-serif" },
  { value: "nunito", label: "Nunito Sans · sıcak, yuvarlak", stack: "var(--font-nunito), ui-sans-serif, system-ui, sans-serif" },
  { value: "system", label: "Sistem yazı tipi · en hızlı", stack: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
];

// ── Renk yardımcıları ────────────────────────────────────────────────────────────────────────────────
const HEX = /^#[0-9a-fA-F]{6}$/;
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
/** a ile b'yi karıştırır: t=0 → a, t=1 → b. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a), y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
}
function luminance(hex: string): number {
  return rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
}
export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (l1 + 0.05) / (l2 + 0.05);
}
/** Beyaz metinle en az `min` kontrast verene kadar koyulaştırır (buton zemini için). */
export function strongOn(hex: string, fg = "#ffffff", min = 4.5): string {
  let c = hex;
  for (let i = 0; i < 40 && contrast(c, fg) < min; i++) c = mix(c, "#000000", 0.05);
  return c;
}
/** Koyu zemin (#121214) üstünde okunur olana kadar açar (koyu modda vurgu/bağlantı). */
export function brightOn(hex: string, bg = "#121214", min = 4.5): string {
  let c = hex;
  for (let i = 0; i < 40 && contrast(c, bg) < min; i++) c = mix(c, "#ffffff", 0.06);
  return c;
}

/** Kaydedilen/gelen değeri güvenle normalize eder (renkler <style>'a girdiği için yalnız #rrggbb kabul edilir). */
export function sanitizeThemeV2(x: unknown): ThemeV2 {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const d = THEME_V2_DEFAULT;
  const hex = (v: unknown, f: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : f);
  const pick = <T extends string>(v: unknown, allowed: readonly T[], f: T): T => (allowed.includes(v as T) ? (v as T) : f);
  const r = Number(o.radius);
  return {
    accent: hex(o.accent, d.accent),
    ctaMode: pick(o.ctaMode, ["accent", "neutral", "custom"] as const, d.ctaMode),
    cta: hex(o.cta, d.cta),
    link: hex(o.link, d.link),
    topbar: pick(o.topbar, ["navy", "black", "accent", "light"] as const, d.topbar),
    sidebar: pick(o.sidebar, ["blue", "neutral", "white", "accent"] as const, d.sidebar),
    canvas: pick(o.canvas, ["gray", "white"] as const, d.canvas),
    font: pick(o.font, ["inter", "manrope", "plex", "nunito", "system"] as const, d.font),
    radius: Number.isFinite(r) ? Math.min(14, Math.max(0, Math.round(r))) : d.radius,
    density: pick(o.density, ["compact", "comfortable"] as const, d.density),
    mode: pick(o.mode, ["light", "dark", "system"] as const, d.mode),
    defaultUi: pick(o.defaultUi, ["v1", "v2"] as const, d.defaultUi),
  };
}

type Vars = Record<string, string>;

/** Tema seçimlerinden türetilen CSS değişkenleri (ui-v2.css'teki temel v2 paletinin ÜSTÜNE yazılır). */
export function themeV2Vars(t: ThemeV2, mode: "light" | "dark"): Vars {
  const dark = mode === "dark";
  // Varsayılan turuncu/mavi seçiliyken ui-v2.css'teki elle ayarlı değerler birebir korunur.
  const isDefAccent = t.accent === THEME_V2_DEFAULT.accent;
  const accent = isDefAccent ? (dark ? "#ff8a3d" : "#ff7a1a") : dark ? brightOn(t.accent, "#121214", 3) : t.accent;
  const strong = (hex: string) => (hex === THEME_V2_DEFAULT.accent ? "#cf4a0a" : strongOn(hex));
  const v: Vars = {
    "--brand": accent,
    "--brand-strong": dark ? brightOn(t.accent) : strong(t.accent),
    "--brand-soft": `color-mix(in srgb, ${accent} ${dark ? 16 : 12}%, transparent)`,
    "--sidebar-primary": accent,
    "--chart-2": accent,
    "--link": t.link === THEME_V2_DEFAULT.link ? (dark ? "#6ea8ff" : "#1a64d6") : dark ? brightOn(t.link) : strongOn(t.link, "#ffffff", 4.5),
    "--radius": `${t.radius}px`,
    "--card-radius": `${Math.min(16, t.radius + 2)}px`,
  };
  // Birincil buton
  if (t.ctaMode === "neutral") {
    Object.assign(v, dark
      ? { "--cta": "#fafafa", "--cta-hover": "#e4e4e7", "--cta-foreground": "#18181b" }
      : { "--cta": "#18181b", "--cta-hover": "#000000", "--cta-foreground": "#ffffff" });
  } else {
    const base = strong(t.ctaMode === "custom" ? t.cta : t.accent);
    Object.assign(v, { "--cta": base, "--cta-hover": base === "#cf4a0a" ? "#b8410a" : mix(base, "#000000", 0.12), "--cta-foreground": "#ffffff" });
  }
  // Üst çubuk
  const tb: Record<ThemeV2["topbar"], Vars> = {
    navy: dark
      ? { "--topbar": "#0b1322", "--topbar-foreground": "#e8eef7", "--topbar-muted": "#9badc6", "--topbar-hover": "rgb(255 255 255 / 0.08)", "--topbar-border": "rgb(255 255 255 / 0.1)", "--topbar-input": "#16233a" }
      : { "--topbar": "#0f1b2d", "--topbar-foreground": "#e8eef7", "--topbar-muted": "#9badc6", "--topbar-hover": "rgb(255 255 255 / 0.08)", "--topbar-border": "rgb(255 255 255 / 0.1)", "--topbar-input": "#1a2a42" },
    black: { "--topbar": dark ? "#0a0a0b" : "#18181b", "--topbar-foreground": "#fafafa", "--topbar-muted": "#a1a1aa", "--topbar-hover": "rgb(255 255 255 / 0.08)", "--topbar-border": "rgb(255 255 255 / 0.1)", "--topbar-input": dark ? "#1c1c1f" : "#27272a" },
    accent: { "--topbar": mix(t.accent, "#000000", dark ? 0.72 : 0.58), "--topbar-foreground": "#ffffff", "--topbar-muted": mix(t.accent, "#ffffff", 0.62), "--topbar-hover": "rgb(255 255 255 / 0.1)", "--topbar-border": "rgb(255 255 255 / 0.12)", "--topbar-input": mix(t.accent, "#000000", dark ? 0.6 : 0.44) },
    light: dark
      ? { "--topbar": "#121214", "--topbar-foreground": "#fafafa", "--topbar-muted": "#a1a1aa", "--topbar-hover": "rgb(255 255 255 / 0.06)", "--topbar-border": "#2a2a2f", "--topbar-input": "#1c1c1f" }
      : { "--topbar": "#ffffff", "--topbar-foreground": "#18181b", "--topbar-muted": "#71717a", "--topbar-hover": "rgb(0 0 0 / 0.05)", "--topbar-border": "#e4e4e7", "--topbar-input": "#f4f4f5" },
  };
  Object.assign(v, tb[t.topbar]);
  // Kenar menü
  const sb: Record<ThemeV2["sidebar"], Vars> = {
    blue: dark
      ? { "--sidebar": "#0f1726", "--sidebar-foreground": "#c9d6ea", "--sidebar-accent": "#1b2a44", "--sidebar-accent-foreground": "#e8eef7", "--sidebar-border": "#1f2c43" }
      : { "--sidebar": "#eff6ff", "--sidebar-foreground": "#1e3a5f", "--sidebar-accent": "#dbeafe", "--sidebar-accent-foreground": "#1e3a5f", "--sidebar-border": "#cddff4" },
    neutral: dark
      ? { "--sidebar": "#121214", "--sidebar-foreground": "#d4d4d8", "--sidebar-accent": "#27272a", "--sidebar-accent-foreground": "#fafafa", "--sidebar-border": "#27272a" }
      : { "--sidebar": "#f4f4f5", "--sidebar-foreground": "#27272a", "--sidebar-accent": "#e4e4e7", "--sidebar-accent-foreground": "#18181b", "--sidebar-border": "#e4e4e7" },
    white: dark
      ? { "--sidebar": "#09090b", "--sidebar-foreground": "#d4d4d8", "--sidebar-accent": "#1c1c1f", "--sidebar-accent-foreground": "#fafafa", "--sidebar-border": "#27272a" }
      : { "--sidebar": "#ffffff", "--sidebar-foreground": "#27272a", "--sidebar-accent": "#f4f4f5", "--sidebar-accent-foreground": "#18181b", "--sidebar-border": "#e4e4e7" },
    accent: dark
      ? { "--sidebar": mix(t.accent, "#09090b", 0.88), "--sidebar-foreground": mix(t.accent, "#ffffff", 0.78), "--sidebar-accent": mix(t.accent, "#09090b", 0.74), "--sidebar-accent-foreground": "#ffffff", "--sidebar-border": mix(t.accent, "#09090b", 0.8) }
      : { "--sidebar": mix(t.accent, "#ffffff", 0.94), "--sidebar-foreground": mix(t.accent, "#000000", 0.62), "--sidebar-accent": mix(t.accent, "#ffffff", 0.84), "--sidebar-accent-foreground": mix(t.accent, "#000000", 0.62), "--sidebar-border": mix(t.accent, "#ffffff", 0.8) },
  };
  Object.assign(v, sb[t.sidebar]);
  v["--canvas"] = dark ? "#09090b" : t.canvas === "white" ? "#ffffff" : "#f3f4f6";
  v["--vt-font"] = FONT_OPTIONS.find((f) => f.value === t.font)?.stack ?? FONT_OPTIONS[0].stack;
  return v;
}

/** Önizleme için tam v2 temel paleti (yönetici eski tasarımdayken de önizleme v2 görünsün). ui-v2.css ile aynı değerler. */
export function themeV2BaseVars(mode: "light" | "dark", density: ThemeV2["density"]): Vars {
  const base: Vars = mode === "dark" ? {
    "--background": "#09090b", "--foreground": "#fafafa", "--card": "#121214", "--card-foreground": "#fafafa", "--popover": "#121214", "--popover-foreground": "#fafafa",
    "--primary": "#fafafa", "--primary-foreground": "#18181b", "--secondary": "#27272a", "--secondary-foreground": "#fafafa", "--muted": "#1c1c1f", "--muted-foreground": "#a1a1aa",
    "--accent": "#27272a", "--accent-foreground": "#fafafa", "--destructive": "#f87171", "--border": "#2a2a2f", "--input": "#3f3f46", "--ring": "#71717a", "--surface": "#121214",
    "--chart-1": "#4b8ff7", "--chart-3": "#2fb37a", "--chart-4": "#9f7aea", "--chart-5": "#f2555a",
    "--sev-critical": "#f2555a", "--sev-critical-soft": "color-mix(in srgb, #f2555a 16%, transparent)", "--sev-critical-fg": "#ff9599",
    "--sev-warning": "#f5a524", "--sev-warning-soft": "color-mix(in srgb, #f5a524 16%, transparent)", "--sev-warning-fg": "#fbc260",
    "--sev-notice": "#4b8ff7", "--sev-notice-soft": "color-mix(in srgb, #4b8ff7 18%, transparent)", "--sev-notice-fg": "#8fbaff",
    "--sev-success": "#2fb37a", "--sev-success-soft": "color-mix(in srgb, #2fb37a 16%, transparent)", "--sev-success-fg": "#6fd6a4",
    "--progress": "#9061f9", "--progress-soft": "color-mix(in srgb, #9061f9 18%, transparent)", "--progress-fg": "#bfa4ff",
  } : {
    "--background": "#ffffff", "--foreground": "#18181b", "--card": "#ffffff", "--card-foreground": "#18181b", "--popover": "#ffffff", "--popover-foreground": "#18181b",
    "--primary": "#18181b", "--primary-foreground": "#fafafa", "--secondary": "#ececef", "--secondary-foreground": "#18181b", "--muted": "#f4f4f5", "--muted-foreground": "#71717a",
    "--accent": "#f4f4f5", "--accent-foreground": "#18181b", "--destructive": "#b91c1c", "--border": "#e4e4e7", "--input": "#d4d4d8", "--ring": "#a1a1aa", "--surface": "#ffffff",
    "--chart-1": "#2f7ced", "--chart-3": "#22a06b", "--chart-4": "#8b5cf6", "--chart-5": "#e5484d",
    "--sev-critical": "#e5484d", "--sev-critical-soft": "#feecec", "--sev-critical-fg": "#c0282d",
    "--sev-warning": "#f59e0b", "--sev-warning-soft": "#fff4dd", "--sev-warning-fg": "#a65800",
    "--sev-notice": "#3b82f6", "--sev-notice-soft": "#e9f1ff", "--sev-notice-fg": "#1d5ccf",
    "--sev-success": "#22a06b", "--sev-success-soft": "#e4f6ec", "--sev-success-fg": "#157a50",
    "--progress": "#7c3aed", "--progress-soft": "#f1eafe", "--progress-fg": "#6425d0",
  };
  const dens: Vars = density === "comfortable"
    ? { "--text-sm": "0.875rem", "--text-sm--line-height": "1.25rem", "--btn-h": "2.25rem", "--btn-h-sm": "2rem", "--btn-h-lg": "2.5rem", "--btn-px": "0.875rem", "--control-h": "2.25rem", "--card-gap": "1rem", "--card-py": "1.25rem", "--card-px": "1.25rem", "--th-h": "2.5rem", "--cell-py": "0.5rem" }
    : { "--text-sm": "0.8125rem", "--text-sm--line-height": "1.125rem", "--btn-h": "2rem", "--btn-h-sm": "1.75rem", "--btn-h-lg": "2.25rem", "--btn-px": "0.75rem", "--control-h": "2rem", "--card-gap": "0.75rem", "--card-py": "0.875rem", "--card-px": "1rem", "--th-h": "2rem", "--cell-py": "0.3125rem" };
  return { ...base, ...dens, "--text-xs": "0.75rem", "--text-xs--line-height": "1rem", "--card-shadow": "none" };
}

const decl = (v: Vars) => Object.entries(v).map(([k, val]) => `${k}:${val}`).join(";");
const SEL = ':root[data-ui="v2"]:has([data-shell="v2"])';
/** Sunucuda <style>'a basılan CSS: ui-v2.css'teki aynı seçicilerle (sonra geldiği için kazanır). */
export function themeV2Css(t: ThemeV2): string {
  return `${SEL}{${decl(themeV2Vars(t, "light"))}}` +
    `:root.dark[data-ui="v2"]:has([data-shell="v2"]){${decl(themeV2Vars(t, "dark"))}}` +
    `${SEL} body{font-family:var(--vt-font)}`;
}
