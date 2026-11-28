"use client";
// Pazaryeri detayı üst menüsü: 1. satır ana bölümler (Ürünler / Siparişler / Finans / İşlemler), 2. satır etkin bölümün sayfaları.
// Öğeler gerçek bağlantı (?tab=…) → yeni sekmede açma ve derin bağlantı çalışır; normal tıklama sayfayı yenilemeden geçer.
import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MpNavItem { key: string; label: string; icon?: LucideIcon; badge?: React.ReactNode; hint?: string }
export interface MpNavGroup { key: string; label: string; icon: LucideIcon; items: MpNavItem[] }

export function MpTopNav({ groups, value, onChange, ariaLabel }: { groups: MpNavGroup[]; value: string; onChange: (key: string) => void; ariaLabel: string }) {
  const active = groups.find((g) => g.items.some((i) => i.key === value)) ?? groups[0];
  const click = (e: React.MouseEvent, key: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); onChange(key);
  };
  return (
    <nav aria-label={ariaLabel} className="sticky top-0 z-20 -mx-1 rounded-lg border bg-background/95 px-1 shadow-xs backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="flex gap-1 overflow-x-auto border-b px-1">
        {groups.map((g) => {
          const on = g.key === active.key; const Icon = g.icon;
          return (
            <a key={g.key} href={`?tab=${g.items[0].key}`} onClick={(e) => click(e, on ? value : g.items[0].key)} aria-current={on ? "page" : undefined}
              className={cn("relative inline-flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm font-medium transition-colors",
                on ? "text-foreground after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-primary" : "text-muted-foreground hover:text-foreground")}>
              <Icon className="size-4" /> {g.label}
              <span className="rounded-full bg-muted px-1.5 text-[10px] tabular-nums text-muted-foreground">{g.items.length}</span>
            </a>
          );
        })}
      </div>
      <div className="flex gap-1 overflow-x-auto px-1 py-1.5">
        {active.items.map((it) => {
          const on = it.key === value; const Icon = it.icon;
          return (
            <a key={it.key} href={`?tab=${it.key}`} onClick={(e) => click(e, it.key)} title={it.hint} aria-current={on ? "page" : undefined}
              className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors",
                on ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
              {Icon && <Icon className="size-4" />} {it.label}
              {it.badge && <span className={cn("text-xs tabular-nums", on ? "text-primary-foreground/80" : "text-muted-foreground")}>{it.badge}</span>}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
