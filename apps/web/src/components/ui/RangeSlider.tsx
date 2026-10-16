"use client";
import React from "react";

/** Çift-tutamaçlı aralık kaydırıcı (min–max). Bağımsız iki native range input'u üst üste bindirir;
 *  seçili aralık dolu bir bar (progressbar hissi) olarak gösterilir. Değerler dışarıda kontrol edilir.
 *  scale="log": fiyat gibi çarpık dağılımlarda (çoğu ürün 0-500 ₺, birkaç uç ürün milyonlarda) ray logaritmiktir —
 *  doğrusal rayda tek piksel binlerce lira atlar ve küçük aralık seçilemez. Çıkan değerler okunaklı yuvarlanır. */
const STEPS = 1000;
const nice = (v: number) => {
  const a = Math.abs(v);
  const q = a < 20 ? 1 : a < 200 ? 5 : a < 1000 ? 10 : a < 5000 ? 50 : a < 20000 ? 100 : a < 100000 ? 500 : 1000;
  return Math.round(v / q) * q;
};
export function RangeSlider({ min, max, value, onChange, step = 1, scale = "linear" }: {
  min: number; max: number; value: [number, number]; onChange: (v: [number, number]) => void; step?: number; scale?: "linear" | "log";
}) {
  const span = Math.max(1, max - min);
  const [lo, hi] = value;
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const log = scale === "log";
  const lmax = Math.log1p(Math.max(0, max - min));
  // Ray konumu (0..STEPS) ↔ değer. Log ölçekte uçlar birebir min/max'a oturur.
  const toPos = (v: number) => (log ? (lmax > 0 ? (Math.log1p(Math.max(0, clamp(v) - min)) / lmax) * STEPS : 0) : clamp(v));
  const fromPos = (p: number) => {
    if (!log) return p;
    if (p <= 0) return min;
    if (p >= STEPS) return max;
    return clamp(nice(min + Math.expm1((p / STEPS) * lmax)));
  };
  const loPct = log ? (toPos(lo) / STEPS) * 100 : ((clamp(lo) - min) / span) * 100;
  const hiPct = log ? (toPos(hi) / STEPS) * 100 : ((clamp(hi) - min) / span) * 100;
  const rMin = log ? 0 : min, rMax = log ? STEPS : max, rStep = log ? 1 : step;

  const setLo = (n: number) => onChange([Math.min(clamp(n), hi), hi]);
  const setHi = (n: number) => onChange([lo, Math.max(clamp(n), lo)]);

  return (
    <div className="relative h-5 select-none">
      {/* Zemin ray */}
      <div className="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-muted" />
      {/* Seçili aralık */}
      <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${loPct}%`, width: `${Math.max(0, hiPct - loPct)}%` }} />
      {/* Alt sınır tutamağı */}
      <input type="range" min={rMin} max={rMax} step={rStep} value={log ? Math.round(toPos(lo)) : clamp(lo)} onChange={(e) => setLo(fromPos(Number(e.target.value)))}
        className="range-thumb pointer-events-none absolute inset-0 h-5 w-full appearance-none bg-transparent" aria-label="Alt sınır" />
      {/* Üst sınır tutamağı */}
      <input type="range" min={rMin} max={rMax} step={rStep} value={log ? Math.round(toPos(hi)) : clamp(hi)} onChange={(e) => setHi(fromPos(Number(e.target.value)))}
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
