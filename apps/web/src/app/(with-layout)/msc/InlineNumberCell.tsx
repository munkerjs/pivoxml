"use client";
// Grid hücresinde çift tıkla sayı düzenleme (Manuel Ürünler: KDV-dahil satış fiyatı / stok). Enter = kaydet, Esc = vazgeç,
// odak dışı = kaydet. Kayıt sırasında hücre kilitlenir; hata olursa düzenleme açık kalır.
import React from "react";
import { Loader2, Pencil } from "lucide-react";

export function InlineNumberCell({ value, display, onSave, integer, title }: {
  value: number;
  display: React.ReactNode;
  onSave: (next: number) => Promise<boolean>;
  integer?: boolean;
  title: string;
}) {
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const done = React.useRef(false);

  const open = (e: React.MouseEvent) => {
    e.stopPropagation();
    done.current = false;
    setText(integer ? String(Math.round(value)) : value.toFixed(2).replace(".", ","));
    setEditing(true);
  };
  const commit = async () => {
    if (done.current) return;
    // Türkçe giriş: "1.234,56" / "1234,56" / "1234.56"
    const raw = text.trim();
    const norm = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
    const n = Number(norm);
    if (raw === "" || !Number.isFinite(n) || (integer && !Number.isInteger(n))) { setEditing(false); return; }
    if (Math.abs(n - value) < (integer ? 0.5 : 0.005)) { setEditing(false); return; }
    done.current = true;
    setBusy(true);
    const ok = await onSave(n).catch(() => false);
    setBusy(false);
    if (ok) setEditing(false); else done.current = false;
  };

  if (!editing) {
    return (
      <span className="group inline-flex cursor-text items-center gap-1" onDoubleClick={open} title={title}>
        {display}
        <Pencil className="size-3 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <input
        autoFocus
        inputMode={integer ? "numeric" : "decimal"}
        className="h-8 w-24 rounded-md border border-input bg-background px-2 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); void commit(); }
          else if (e.key === "Escape") { e.preventDefault(); done.current = true; setEditing(false); }
        }}
      />
      {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
    </span>
  );
}
