"use client";
import React from "react";
import { Input } from "@/components/ui/input";
import { BANNER_SIZE_PRESETS, MIN_SIDE, MAX_SIDE } from "@/lib/banners/catalog";

const sel = "h-9 w-full rounded-md border bg-background px-2 text-sm";

/** Ölçü seçimi: hazır ölçüler + özel (genişlik × yükseklik px). */
export function SizePicker({ width, height, onChange }: { width: number; height: number; onChange: (w: number, h: number) => void }) {
  const preset = BANNER_SIZE_PRESETS.find((p) => p.width === width && p.height === height)?.id ?? "custom";
  const [custom, setCustom] = React.useState(preset === "custom");
  const value = custom ? "custom" : preset;
  return (
    <div className="space-y-2">
      <select className={sel} value={value} onChange={(e) => {
        const p = BANNER_SIZE_PRESETS.find((x) => x.id === e.target.value);
        if (p) { setCustom(false); onChange(p.width, p.height); } else setCustom(true);
      }}>
        {BANNER_SIZE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label} — {p.width}×{p.height}</option>)}
        <option value="custom">Özel ölçü…</option>
      </select>
      {value === "custom" && (
        <div className="flex items-center gap-2">
          <Input type="number" min={MIN_SIDE} max={MAX_SIDE} value={width} onChange={(e) => onChange(Number(e.target.value) || 0, height)} aria-label="Genişlik (px)" className="tabular-nums" />
          <span className="text-muted-foreground">×</span>
          <Input type="number" min={MIN_SIDE} max={MAX_SIDE} value={height} onChange={(e) => onChange(width, Number(e.target.value) || 0)} aria-label="Yükseklik (px)" className="tabular-nums" />
          <span className="text-xs text-muted-foreground">px</span>
        </div>
      )}
    </div>
  );
}
