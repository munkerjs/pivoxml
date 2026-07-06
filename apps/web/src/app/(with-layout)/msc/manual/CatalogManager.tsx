"use client";
import React from "react";
import { toast } from "sonner";
import { Plus, Trash2, Loader2 } from "lucide-react";
import type { ProductCatalogKind, CatalogItem } from "@velocity/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addCatalog, removeCatalog } from "./catalogActions";

/** Tek bir katalog türünü (marka/kategori/birim/KDV) yönetir: ekle + listele + sil. */
export function CatalogManager({ kind, title, placeholder, numeric, initial }: {
  kind: ProductCatalogKind; title: string; placeholder: string; numeric?: boolean; initial: CatalogItem[];
}) {
  const [items, setItems] = React.useState<CatalogItem[]>(initial);
  const [val, setVal] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const add = async () => {
    const v = val.trim();
    if (!v) return;
    setBusy(true);
    const r = await addCatalog(kind, v);
    setBusy(false);
    if (!r.ok || !r.item) { toast.error(r.error ?? "Eklenemedi"); return; }
    if (items.some((i) => i.id === r.item!.id)) toast.info("Zaten listede");
    else setItems((s) => [...s, r.item!].sort((a, b) => a.value.localeCompare(b.value, "tr")));
    setVal("");
  };
  const del = async (id: string) => {
    const prev = items;
    setItems((s) => s.filter((i) => i.id !== id));
    const r = await removeCatalog(id);
    if (!r.ok) { setItems(prev); toast.error(r.error ?? "Silinemedi"); }
  };

  const fmt = (v: string) => (numeric ? `%${v}` : v);

  return (
    <div className="max-w-md space-y-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">Buraya eklediğiniz değerler, yeni manuel ürün formunda açılır listede çıkar.</p>
      </div>
      <div className="flex gap-2">
        <Input
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder={placeholder}
          type={numeric ? "number" : "text"}
          {...(numeric ? { min: 0, step: "1" } : {})}
        />
        <Button onClick={add} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Ekle</Button>
      </div>
      {items.length === 0 ? (
        <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Henüz kayıt yok.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between px-3 py-2 text-sm">
              <span className="tabular-nums">{fmt(i.value)}</span>
              <button type="button" onClick={() => del(i.id)} className="text-muted-foreground hover:text-destructive" title="Sil"><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
