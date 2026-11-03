"use client";
// Dikey bölüm menüsü (site detayı + Tasarım alt sekmeleri). Masaüstünde solda gruplu liste, mobilde üstte açılır
// seçim. Öğeler gerçek bağlantıdır (?tab=…) → orta tık/yeni sekme ve derin bağlantı çalışır; normal tıklama sayfayı
// yeniden yüklemeden geçer. Klavye: Yukarı/Aşağı/Home/End öğeler arasında gezer, Enter açar; etkin öğe aria-current.
import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SiteNavItem { key: string; label: string; icon?: LucideIcon; badge?: React.ReactNode; hint?: string }
export interface SiteNavGroup { label?: string; items: SiteNavItem[] }

export function SiteNav({ groups, value, onChange, hrefFor, ariaLabel, disabled, className, mobileLabel = "Bölüm" }: {
  groups: SiteNavGroup[]; value: string; onChange: (key: string) => void; hrefFor: (key: string) => string;
  ariaLabel: string; disabled?: boolean; className?: string; mobileLabel?: string;
}) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const selectId = React.useId();
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const links = Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>("a[data-nav-item]") ?? []);
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (!links.length) return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? links.length - 1
      : e.key === "ArrowDown" ? (i + 1) % links.length : (i - 1 + links.length) % links.length;
    links[next]?.focus();
  };
  return (
    <div className={cn("min-w-0", className)}>
      {/* Mobil: açılır seçim (yerel select → ekran okuyucu + dokunmatik dostu). */}
      <div className="md:hidden">
        <label htmlFor={selectId} className="mb-1 block text-xs font-medium text-muted-foreground">{mobileLabel}</label>
        <select id={selectId} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
          {groups.map((g, gi) => (
            g.label
              ? <optgroup key={gi} label={g.label}>{g.items.map((it) => <option key={it.key} value={it.key}>{it.label}</option>)}</optgroup>
              : g.items.map((it) => <option key={it.key} value={it.key}>{it.label}</option>)
          ))}
        </select>
      </div>
      {/* Masaüstü: gruplu dikey liste. */}
      <nav aria-label={ariaLabel} className="hidden md:block">
        <div ref={listRef} onKeyDown={onKeyDown} className="space-y-3">
          {groups.map((g, gi) => (
            <div key={gi} role="group" aria-label={g.label}>
              {g.label && <div className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/80">{g.label}</div>}
              <ul className="space-y-0.5">
                {g.items.map((it) => {
                  const active = it.key === value;
                  const Icon = it.icon;
                  return (
                    <li key={it.key}>
                      <a
                        data-nav-item
                        href={hrefFor(it.key)}
                        aria-current={active ? "page" : undefined}
                        aria-disabled={disabled || undefined}
                        title={it.hint}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; // yeni sekme vb.
                          e.preventDefault();
                          if (!disabled) onChange(it.key);
                        }}
                        className={cn(
                          "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                          active ? "bg-muted font-medium text-foreground shadow-xs" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                          disabled && !active && "pointer-events-none opacity-50",
                        )}
                      >
                        {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
                        <span className="min-w-0 flex-1 truncate">{it.label}</span>
                        {it.badge}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>
    </div>
  );
}
