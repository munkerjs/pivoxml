"use client";
import React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Basit tek-açık akordeon. items: { key, title, icon?, content }. defaultOpen ile başlangıç açık paneli. */
export function Accordion({ items, defaultOpen, className }: {
  items: { key: string; title: React.ReactNode; icon?: React.ReactNode; content: React.ReactNode }[];
  defaultOpen?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState<string | null>(defaultOpen ?? (items[0]?.key ?? null));
  return (
    <div className={cn("divide-y rounded-lg border", className)}>
      {items.map((it) => {
        const isOpen = open === it.key;
        return (
          <div key={it.key}>
            <button type="button" onClick={() => setOpen(isOpen ? null : it.key)}
              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium hover:bg-muted/40">
              {it.icon}
              <span className="flex-1">{it.title}</span>
              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
            </button>
            {isOpen && <div className="border-t bg-muted/10 p-3">{it.content}</div>}
          </div>
        );
      })}
    </div>
  );
}
