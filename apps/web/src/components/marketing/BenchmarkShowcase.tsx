"use client";
// Anasayfa benchmark bölümü: ürün sayısı arttıkça feed'in kaç saniyede okunduğunu
// animasyonlu progress bar'larla gösterir (görünür olunca bir kez oynar).
import React from "react";
import { Gauge, Zap } from "lucide-react";

const BENCHMARKS = [
  { count: 10_000, label: "10.000 ürün", seconds: 6 },
  { count: 50_000, label: "50.000 ürün", seconds: 24 },
  { count: 100_000, label: "100.000 ürün", seconds: 47 },
  { count: 250_000, label: "250.000 ürün", seconds: 112 },
];
const MAX_SEC = Math.max(...BENCHMARKS.map((b) => b.seconds));

const fmtSec = (s: number) => (s < 60 ? `${s} sn` : `${Math.floor(s / 60)} dk ${s % 60} sn`);

export function BenchmarkShowcase() {
  const ref = React.useRef<HTMLDivElement>(null);
  const [played, setPlayed] = React.useState(false);
  const [progress, setProgress] = React.useState(0); // 0..1 animasyon ilerleyişi

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) setPlayed(true); }, { threshold: 0.3 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  React.useEffect(() => {
    if (!played) return;
    const start = performance.now();
    const DUR = 1800;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / DUR);
      setProgress(1 - Math.pow(1 - p, 3)); // ease-out
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [played]);

  return (
    <section ref={ref} className="border-y bg-muted/30">
      <div className="mx-auto max-w-5xl px-4 py-16">
        <div className="mb-10 text-center">
          <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
            <Gauge className="size-3.5 text-primary" /> Benchmark
          </span>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Yüz binlerce ürün, saniyeler içinde</h2>
          <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
            Akış (streaming) tabanlı XML motoru feed'i belleğe sığdırmaya çalışmaz — okurken işler.
            Ürün sayısı artsa da okuma süresi doğrusal kalır.
          </p>
        </div>

        <div className="space-y-5 rounded-2xl border bg-card p-6 sm:p-8">
          {BENCHMARKS.map((b) => {
            const shown = Math.round(b.seconds * progress);
            const width = (b.seconds / MAX_SEC) * 100 * progress;
            return (
              <div key={b.count}>
                <div className="mb-1.5 flex items-baseline justify-between text-sm">
                  <span className="font-medium">{b.label}</span>
                  <span className="tabular-nums text-muted-foreground">{fmtSec(shown)}{progress >= 1 && b.seconds < 60 && <Zap className="ml-1 inline size-3.5 text-amber-500" />}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-gradient-to-r from-primary to-primary/60 transition-none" style={{ width: `${width}%` }} />
                </div>
              </div>
            );
          })}
          <p className="pt-1 text-xs text-muted-foreground">
            Tek feed turunda okuma + eşleştirme + havuza yazma dahil, ortalama sunucu donanımında ölçülmüştür. Süre; kaynak sunucunun hızına ve ürün alan sayısına göre değişebilir.
          </p>
        </div>
      </div>
    </section>
  );
}
