"use client";
import { useState } from "react";
import { Store } from "lucide-react";
const platforms: Record<string, { name: string; logo: string }> = {
  woocommerce: { name: "WooCommerce", logo: "/assets/platforms/woocommerce.png" },
  trendyol: { name: "Trendyol", logo: "/assets/marketplaces/trendyol.png" },
  hepsiburada: { name: "Hepsiburada", logo: "/assets/marketplaces/hepsiburada.png" },
  n11: { name: "N11", logo: "/assets/marketplaces/n11.png" },
};
const colors = [
  "border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-200",
  "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200",
  "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
  "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200",
  "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
];
export function ChannelIdentity({ id, name, type, logoUrl }: { id: string; name: string; type: string; logoUrl?: string | null }) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const [failedPlatform, setFailedPlatform] = useState(false);
  const platform = platforms[type];
  const hash = Array.from(id).reduce((h, c) => ((h * 31 + c.charCodeAt(0)) >>> 0), 0);
  const showLogo = logoUrl && logoUrl !== failedLogo;
  return <span title={`${name} · ${platform?.name ?? type}`} aria-label={`${name} · ${platform?.name ?? type}`} className="inline-flex h-5 max-w-[220px] items-center gap-1.5 align-middle">
    {platform && !failedPlatform ? <img src={platform.logo} alt={platform.name} className="h-4 w-9 shrink-0 object-contain" onError={() => setFailedPlatform(true)} /> : <Store aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
    <span className={`inline-flex h-5 min-w-0 items-center rounded border px-2 text-xs font-medium ${colors[hash % colors.length]}`}>
      {showLogo ? <span className="inline-flex h-4 w-24 items-center rounded-sm bg-white px-1"><img src={logoUrl} alt={name} className="h-4 w-full object-contain" onError={() => setFailedLogo(logoUrl)} /></span> : <span className="truncate">{name}</span>}
    </span>
  </span>;
}
