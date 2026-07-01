"use client";
import React, { useEffect, useRef, useState } from "react";
import { ChevronsUpDown, Search, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectOption { value: string; label: string }

/** Aranabilir tekli seçim (select2 benzeri). Açılır liste absolute overlay — modal/popup yüksekliğini itmez. */
export function SearchSelect({ value, onChange, options, placeholder = "Hepsi", allLabel = "Hepsi" }: {
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  placeholder?: string;
  allLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);
  const filtered = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  const pick = (v: string) => { onChange(v); setOpen(false); setQ(""); };

  // Dışarı tıklamada kapat (backdrop yok → offcanvas scroll'unu engellemez).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) { setOpen(false); setQ(""); } };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
        <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected ? selected.label : placeholder}</span>
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-md border bg-popover shadow-md">
          <div className="flex items-center gap-1.5 border-b px-2 py-1.5">
            <Search className="size-3.5 text-muted-foreground" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ara…" className="w-full bg-transparent text-sm outline-none" />
          </div>
          <div className="max-h-56 overflow-auto p-1">
            <button type="button" onClick={() => pick("")}
              className="block w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-accent">{allLabel}</button>
            {filtered.map((o) => (
              <button key={o.value} type="button" onClick={() => pick(o.value)}
                className={cn("flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-accent", o.value === value && "bg-accent")}>
                <span className="truncate">{o.label}</span>{o.value === value && <Check className="size-3.5 shrink-0" />}
              </button>
            ))}
            {filtered.length === 0 && <p className="px-2 py-2 text-sm text-muted-foreground">Sonuç yok</p>}
          </div>
        </div>
      )}
    </div>
  );
}
