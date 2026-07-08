"use client";
import React from "react";

/** Çift-tutamaçlı aralık kaydırıcı (min–max). Bağımsız iki native range input'u üst üste bindirir;
 *  seçili aralık dolu bir bar (progressbar hissi) olarak gösterilir. Değerler dışarıda kontrol edilir. */
export function RangeSlider({ min, max, value, onChange, step = 1 }: {
  min: number; max: number; value: [number, number]; onChange: (v: [number, number]) => void; step?: number;
}) {
  const span = Math.max(1, max - min);
  const [lo, hi] = value;
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const loPct = ((clamp(lo) - min) / span) * 100;
  const hiPct = ((clamp(hi) - min) / span) * 100;

  const setLo = (n: number) => onChange([Math.min(clamp(n), hi), hi]);
  const setHi = (n: number) => onChange([lo, Math.max(clamp(n), lo)]);

  return (
    <div className="relative h-5 select-none">
      {/* Zemin ray */}
      <div className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-muted" />
      {/* Seçili aralık */}
      <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${loPct}%`, width: `${Math.max(0, hiPct - loPct)}%` }} />
      {/* Alt sınır tutamağı */}
      <input type="range" min={min} max={max} step={step} value={clamp(lo)} onChange={(e) => setLo(Number(e.target.value))}
        className="range-thumb pointer-events-none absolute inset-0 h-5 w-full appearance-none bg-transparent" aria-label="Alt sınır" />
      {/* Üst sınır tutamağı */}
      <input type="range" min={min} max={max} step={step} value={clamp(hi)} onChange={(e) => setHi(Number(e.target.value))}
        className="range-thumb pointer-events-none absolute inset-0 h-5 w-full appearance-none bg-transparent" aria-label="Üst sınır" />
      <style jsx>{`
        .range-thumb::-webkit-slider-thumb {
          pointer-events: auto;
          appearance: none;
          height: 16px; width: 16px; border-radius: 9999px;
          background: var(--primary); border: 2px solid var(--background);
          box-shadow: 0 1px 2px rgb(0 0 0 / 0.2); cursor: pointer;
        }
        .range-thumb::-moz-range-thumb {
          pointer-events: auto;
          height: 16px; width: 16px; border-radius: 9999px;
          background: var(--primary); border: 2px solid var(--background); cursor: pointer;
        }
      `}</style>
    </div>
  );
}
