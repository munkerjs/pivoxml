// Verilen hex için okunabilir önyüz (foreground) rengini seçer (siyah/beyaz).
function readableForeground(hex: string): string {
  const m = hex.replace("#", "");
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  // YIQ parlaklık
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 140 ? "#0a0a0a" : "#ffffff";
}

export function themeCss(primary: string, secondary: string): string {
  const pf = readableForeground(primary);
  const sf = readableForeground(secondary);
  // Hem :root hem .dark için marka rengini bağla; aktif menü primary'den gelir.
  return `:root,.dark{--primary:${primary};--primary-foreground:${pf};` +
    `--secondary:${secondary};--secondary-foreground:${sf};` +
    `--ring:${primary};--sidebar-primary:${primary};--sidebar-primary-foreground:${pf};}`;
}
