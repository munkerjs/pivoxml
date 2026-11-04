"use client";
// Elle renk grubu düzenleyici (Ürün detayı > Renk varyantları + Ürün Varyantları > Renk). Grup = aynı ürünün farklı renkleri;
// her kart kendi ürün sayfasıdır, sitede renk kutucuğu diğerinin sayfasına gider. Liste grubun TAMAMIDIR (kaydedince
// listede olmayan eski üyeler gruptan çıkar). Ürün kartının <form>'u içinde de kullanılır → her düğme type="button".
import React from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Loader2, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { guessColor, swatchHex } from "@/lib/colorVariants/match";
import { MscPickerModal, type PickedMsc } from "../MscPickerModal";
import { saveColorGroup, type CardColorSuggestion } from "./actions";

export interface EditorMember { mscId: string; name: string; sku: string | null; image: string | null; stock?: number; color: string; hex: string | null }

export function pushSummary(p: { sites: number; written: number; failed: number; errors: string[] }): string {
  if (!p.sites) return "Ürünler henüz bir sitede yayında değil; yayınlanınca renk bilgisi de gider.";
  return p.failed ? `${p.written} üründe güncellendi, ${p.failed} üründe yazılamadı${p.errors[0] ? ` (${p.errors[0]})` : ""}.` : `Sitelerde ${p.written} ürün güncellendi.`;
}

export function ColorGroupEditor({ groupKey, anchorId, initial, suggestions = [], onSaved, onCancel }: {
  groupKey: string | null;
  /** Ürün detayından açıldıysa bu kart listeden çıkarılamaz. */
  anchorId?: string;
  initial: EditorMember[];
  suggestions?: CardColorSuggestion[];
  onSaved: (groupKey: string) => void;
  onCancel?: () => void;
}) {
  const [rows, setRows] = React.useState<EditorMember[]>(initial);
  const [picker, setPicker] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const ids = new Set(rows.map((r) => r.mscId));
  const open = suggestions.filter((s) => !ids.has(s.id));

  const add = (list: EditorMember[]) => setRows((r) => [...r, ...list.filter((x) => !r.some((y) => y.mscId === x.mscId))].slice(0, 30));
  const fromSuggestion = (s: CardColorSuggestion): EditorMember => ({ mscId: s.id, name: s.name, sku: s.sku, image: s.image, stock: s.stock, color: s.color, hex: null });
  const set = (i: number, p: Partial<EditorMember>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) => setRows((r) => {
    const j = i + d;
    if (j < 0 || j >= r.length) return r;
    const n = [...r]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });

  const save = async () => {
    if (rows.length < 2) { toast.error("Renk grubu için en az 2 ürün gerekir."); return; }
    if (rows.some((r) => !r.color.trim())) { toast.error("Her ürünün rengini yazın."); return; }
    setBusy(true);
    try {
      const r = await saveColorGroup(groupKey, rows.map((x) => ({ mscId: x.mscId, color: x.color, hex: x.hex })));
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`Renk grubu kaydedildi. ${pushSummary(r.push)}`);
      onSaved(r.groupKey);
    } catch { toast.error("Kaydedilemedi."); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-lg border">
        {rows.map((r, i) => {
          const auto = swatchHex(r.color);
          return (
            <li key={r.mscId} className="flex flex-wrap items-center gap-3 p-2">
              <div className="flex flex-col">
                <button type="button" className="text-muted-foreground hover:text-foreground disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Yukarı"><ArrowUp className="size-3.5" /></button>
                <button type="button" className="text-muted-foreground hover:text-foreground disabled:opacity-30" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Aşağı"><ArrowDown className="size-3.5" /></button>
              </div>
              {r.image
                // eslint-disable-next-line @next/next/no-img-element -- kart görseli (önizleme)
                ? <img src={r.image} alt="" className="size-11 shrink-0 rounded border bg-white object-contain" />
                : <div className="size-11 shrink-0 rounded border bg-muted" />}
              <div className="min-w-[180px] flex-1">
                <div className="line-clamp-2 text-sm">{r.name}{r.mscId === anchorId && <span className="ml-1 text-xs text-muted-foreground">(bu ürün)</span>}</div>
                <div className="text-[11px] text-muted-foreground">{r.sku ?? "—"}{r.stock != null ? ` · stok ${r.stock}` : ""}</div>
              </div>
              <Input value={r.color} maxLength={60} placeholder="Renk adı" className="w-40" onChange={(e) => set(i, { color: e.target.value })} aria-label="Renk adı" />
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Sitede 'renk kutusu' görünümünde kullanılır. Boş = renk adından otomatik.">
                <input type="color" value={r.hex ?? auto ?? "#cccccc"} onChange={(e) => set(i, { hex: e.target.value })} className="h-8 w-9 cursor-pointer rounded border bg-transparent p-0.5" aria-label="Kutucuk rengi" />
                {r.hex ? <button type="button" className="underline" onClick={() => set(i, { hex: null })}>otomatik</button> : <span>{auto ? "otomatik" : "renk yok"}</span>}
              </label>
              {r.mscId !== anchorId && (
                <button type="button" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive" onClick={() => setRows((x) => x.filter((y) => y.mscId !== r.mscId))} aria-label="Gruptan çıkar"><X className="size-4" /></button>
              )}
            </li>
          );
        })}
        {!rows.length && <li className="p-3 text-sm text-muted-foreground">Henüz ürün yok.</li>}
      </ul>

      {open.length > 0 && (
        <div className="space-y-2 rounded-lg border border-sky-500/30 bg-sky-500/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4 text-sky-700" /> Addan bulunan diğer renkler</p>
            <Button type="button" size="sm" variant="outline" onClick={() => add(open.map(fromSuggestion))}>Hepsini ekle ({open.length})</Button>
          </div>
          <ul className="flex flex-wrap gap-2">
            {open.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => add([fromSuggestion(s)])} title={s.name + (s.inGroup ? " — başka bir renk grubunda; eklenirse bu gruba taşınır" : "")}
                  className="inline-flex max-w-[260px] items-center gap-2 rounded-md border bg-background px-2 py-1 text-xs hover:border-primary">
                  {s.image
                    // eslint-disable-next-line @next/next/no-img-element -- kart görseli (önizleme)
                    ? <img src={s.image} alt="" className="size-7 rounded object-contain" />
                    : null}
                  <span className="font-medium">{s.color}</span>
                  {s.inGroup && <span className="text-amber-700">· başka grupta</span>}
                  <Plus className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setPicker(true)} disabled={rows.length >= 30}><Plus className="size-4" /> Ürün ekle</Button>
        <div className="flex gap-2">
          {onCancel && <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy}>Vazgeç</Button>}
          <Button type="button" size="sm" onClick={save} disabled={busy || rows.length < 2}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet ve sitelere gönder</Button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">Aynı grupta iki ürün aynı renk olamaz. Başka bir gruptaki ürünü eklerseniz o gruptan buraya taşınır. Kaydedince ürünlerin yayında olduğu Pivomart sitelerine hemen yazılır.</p>

      {picker && (
        <MscPickerModal open onClose={() => setPicker(false)} initial={[]} max={30 - rows.length} title="Renk grubuna ürün ekle"
          onApply={(picked: PickedMsc[]) => { add(picked.map((p) => ({ mscId: p.id, name: p.name, sku: p.sku, image: p.image, color: guessColor(p.name), hex: null }))); setPicker(false); }} />
      )}
    </div>
  );
}
