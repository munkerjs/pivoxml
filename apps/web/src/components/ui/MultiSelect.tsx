"use client";
import React, { useState } from "react";
import { X } from "lucide-react";

/** Aranabilir, sıralı çoklu seçim (select2 benzeri). Seçilenler `name` ile gizli input olarak sırayla gönderilir. */
export function MultiSelect({ name, options, defaultValue = [], placeholder, onChange }: {
  name: string;
  options: readonly { key: string; label: string }[];
  defaultValue?: string[];
  placeholder?: string;
  onChange?: (keys: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>(defaultValue);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  // Kaynak veride (ör. Woo kategorileri) mükerrer anahtar olabilir → React key çakışmasını önlemek için tekilleştir.
  const uniqueOptions = React.useMemo(() => {
    const seen = new Set<string>();
    return options.filter((o) => (seen.has(o.key) ? false : (seen.add(o.key), true)));
  }, [options]);
  const labelOf = (k: string) => uniqueOptions.find((o) => o.key === k)?.label ?? k;
  const available = uniqueOptions.filter((o) => !selected.includes(o.key) && o.label.toLowerCase().includes(q.toLowerCase()));
  // Not: onChange'i setState güncelleyicisi İÇİNDE çağırmak "render sırasında başka bileşeni güncelleme"
  // hatası verir. Bu yüzden yeni diziyi güncelleyicinin dışında hesaplayıp ayrıca bildiriyoruz.
  const add = (k: string) => { const n = [...selected, k]; setSelected(n); setQ(""); onChange?.(n); };
  const remove = (k: string) => { const n = selected.filter((x) => x !== k); setSelected(n); onChange?.(n); };

  return (
    <div className="relative">
      {selected.map((k) => <input key={k} type="hidden" name={name} value={k} />)}
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-transparent p-2 shadow-xs">
        {selected.map((k, i) => (
          <span key={k} className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-xs">
            <span className="text-muted-foreground">{i + 1}.</span>{labelOf(k)}
            <button type="button" onClick={() => remove(k)} className="hover:text-destructive"><X className="size-3" /></button>
          </span>
        ))}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={selected.length ? "" : (placeholder ?? "Ara ve ekle…")}
          className="min-w-[140px] flex-1 bg-transparent text-sm outline-none"
        />
      </div>
      {open && available.length > 0 && (
        <div className="mt-1 max-h-48 w-full overflow-auto rounded-md border bg-popover p-1 shadow-md">
          {available.map((o) => (
            <button key={o.key} type="button" onMouseDown={(e) => { e.preventDefault(); add(o.key); }}
              className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-accent">
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
