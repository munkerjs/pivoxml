"use client";
// Ortak "Sütunlar" paneli (DataGrid + SimpleGrid): sütun göster/gizle, sürükle-bırak / ok ile sıralama, arama,
// tümünü göster, genişlikleri sıfırla, ekrana sığdır, satır yoğunluğu, varsayılana dön. Tercihler grid'de saklanır.
import React from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, RotateCcw, Search, Maximize2, Rows3 } from "lucide-react";
import { Offcanvas } from "@/components/ui/Offcanvas";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ColumnsPanelItem { id: string; label: string; visible: boolean; canHide: boolean; width?: number | null; sortable?: boolean }
export type GridDensity = "normal" | "compact";

export function ColumnsPanel({ open, onClose, items, onToggle, onReorder, onShowAll, onReset, onResetWidths, onFit, density, onDensity }: {
  open: boolean; onClose: () => void; items: ColumnsPanelItem[];
  onToggle: (id: string) => void; onReorder: (ids: string[]) => void; onShowAll: () => void; onReset: () => void;
  onResetWidths?: () => void; onFit?: () => void; density?: GridDensity; onDensity?: (d: GridDensity) => void;
}) {
  const [q, setQ] = React.useState("");
  const [drag, setDrag] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const visibleCount = items.filter((i) => i.visible).length;
  const ql = q.trim().toLocaleLowerCase("tr-TR");
  const shown = ql ? items.filter((i) => i.label.toLocaleLowerCase("tr-TR").includes(ql)) : items;
  const move = (id: string, to: number) => {
    const ids = items.map((i) => i.id);
    const from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || from === to) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    onReorder(ids);
  };
  const drop = (target: string) => {
    if (!drag || drag === target) return;
    move(drag, items.findIndex((i) => i.id === target));
  };
  const hasWidths = items.some((i) => i.width);

  return (
    <Offcanvas open={open} onClose={onClose} title={<span>Sütunlar <span className="font-normal text-muted-foreground">({visibleCount}/{items.length} görünür)</span></span>}
      footer={
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onShowAll}><Eye className="size-4" /> Tümünü göster</Button>
          <Button type="button" variant="outline" size="sm" onClick={onReset}><RotateCcw className="size-4" /> Varsayılana dön</Button>
          <Button type="button" size="sm" className="ml-auto" onClick={onClose}>Tamam</Button>
        </div>
      }>
      <div className="space-y-4">
        {(onDensity || onFit || onResetWidths) && (
          <div className="space-y-2 rounded-lg border p-3">
            <p className="text-xs font-medium text-muted-foreground">Görünüm</p>
            {onDensity && (
              <div className="flex items-center gap-2 text-sm">
                <Rows3 className="size-4 text-muted-foreground" /> Satır yüksekliği
                <div className="ml-auto inline-flex rounded-md border p-0.5">
                  {(["normal", "compact"] as const).map((d) => (
                    <button key={d} type="button" onClick={() => onDensity(d)} className={cn("rounded px-2.5 py-1 text-xs", density === d ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                      {d === "normal" ? "Normal" : "Sıkı"}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {onFit && <Button type="button" variant="outline" size="sm" onClick={onFit}><Maximize2 className="size-4" /> Ekrana sığdır</Button>}
              {onResetWidths && hasWidths && <Button type="button" variant="outline" size="sm" onClick={onResetWidths}>Genişlikleri sıfırla</Button>}
            </div>
          </div>
        )}
        <div className="relative">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sütun ara…" className="pl-8" />
        </div>
        <p className="text-[11px] text-muted-foreground">Göz simgesiyle sütunu aç/kapat; tutamaktan sürükleyerek ya da oklarla sırala. {ql ? "Arama sırasında sürükleme kapalı." : ""}</p>
        <ul className="divide-y rounded-lg border">
          {shown.map((it) => {
            const idx = items.findIndex((x) => x.id === it.id);
            return (
              <li key={it.id}
                draggable={!ql}
                onDragStart={(e) => { setDrag(it.id); e.dataTransfer.effectAllowed = "move"; }}
                onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(it.id); } }}
                onDragLeave={() => setOver((o) => (o === it.id ? null : o))}
                onDrop={(e) => { e.preventDefault(); drop(it.id); setDrag(null); setOver(null); }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                className={cn("flex items-center gap-2 px-2 py-1.5 text-sm", drag === it.id && "opacity-40", over === it.id && drag !== it.id && "bg-primary/10", !it.visible && "text-muted-foreground")}>
                <GripVertical className={cn("size-4 shrink-0 text-muted-foreground", ql ? "opacity-30" : "cursor-grab")} />
                <button type="button" disabled={!it.canHide} onClick={() => onToggle(it.id)} title={it.canHide ? (it.visible ? "Gizle" : "Göster") : "Bu sütun gizlenemez"}
                  className={cn("rounded p-1 hover:bg-muted disabled:opacity-40", it.visible ? "text-primary" : "text-muted-foreground")}>
                  {it.visible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                </button>
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
                {it.width ? <span className="text-[10px] tabular-nums text-muted-foreground">{it.width}px</span> : null}
                <div className="flex shrink-0">
                  <Button type="button" variant="ghost" size="icon" className="size-7" disabled={idx <= 0} onClick={() => move(it.id, idx - 1)} title="Yukarı"><ArrowUp className="size-3.5" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="size-7" disabled={idx >= items.length - 1} onClick={() => move(it.id, idx + 1)} title="Aşağı"><ArrowDown className="size-3.5" /></Button>
                </div>
              </li>
            );
          })}
          {!shown.length && <li className="px-3 py-4 text-center text-xs text-muted-foreground">Eşleşen sütun yok.</li>}
        </ul>
      </div>
    </Offcanvas>
  );
}

/** Tarayıcı deposu (sessiz hata). */
export const gridStore = {
  get<T>(key: string | null): T | null { if (!key) return null; try { const r = localStorage.getItem(key); return r ? (JSON.parse(r) as T) : null; } catch { return null; } },
  set(key: string | null, v: unknown) { if (!key) return; try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* yoksay */ } },
  del(key: string | null) { if (!key) return; try { localStorage.removeItem(key); } catch { /* yoksay */ } },
};
/** Kayıtlı sırayı mevcut sütunlarla birleştir: kayıtta olmayan (yeni eklenen) sütunlar varsayılan yerlerinde araya girer. */
export function mergeOrder(saved: string[] | null, current: string[]): string[] {
  if (!saved?.length) return current;
  const known = saved.filter((id) => current.includes(id));
  const out = [...known];
  current.forEach((id, i) => {
    if (out.includes(id)) return;
    const prev = current.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, id);
  });
  return out;
}
