"use client";
// Site detayı > "REST API": bu siteye yapılan CANLI WooCommerce/WP REST API çağrılarını gösterir — hız,
// eş zamanlılık, gecikme (avg/p95), hata oranı + endpoint kırılımı + son çağrılar. Amaç: uygulamanın siteye
// yarattığı yükü ve site yavaşlığını anlık ölçmek. Kaynak: Redis (wooRequest/wpV2Request/vstRequest yazar).
import React from "react";
import { Activity, AlertTriangle, CheckCircle2, Gauge, Timer, Zap, Layers, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getSiteApiMetrics } from "./actions";
import type { WooApiMetrics } from "@/lib/woo/apiMetrics";

const fmt = (n: number) => n.toLocaleString("tr-TR");
const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)} sn` : `${n} ms`);
const latColor = (n: number) => (n <= 0 ? "text-muted-foreground" : n < 800 ? "text-emerald-600 dark:text-emerald-400" : n < 2500 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400");
const statusColor = (s: number) => (s === 0 ? "text-red-600 dark:text-red-400" : s < 300 ? "text-emerald-600 dark:text-emerald-400" : s < 400 ? "text-sky-600 dark:text-sky-400" : "text-red-600 dark:text-red-400");
const clock = (t: number) => new Date(t).toLocaleTimeString("tr-TR", { hour12: false });

function Stat({ icon, label, value, sub, valueClass }: { icon: React.ReactNode; label: string; value: React.ReactNode; sub?: string; valueClass?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">{icon}{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${valueClass ?? ""}`}>{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground tabular-nums">{sub}</div>}
    </div>
  );
}

export function WooApiUsagePanel({ channelId, active = true }: { channelId: string; storeUrl?: string; active?: boolean }) {
  const [m, setM] = React.useState<WooApiMetrics | null>(null);
  const [live, setLive] = React.useState(true);
  const [err, setErr] = React.useState(false);

  React.useEffect(() => {
    if (!active) return; // yalnız "REST API" sekmesi açıkken yokla (forceMount → pasif sekmede boşuna DB+Redis yükü olmasın)
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      // Sekme arka plandaysa (document.hidden) yoklamayı seyrelt.
      if (typeof document !== "undefined" && document.hidden) { timer = setTimeout(tick, 5000); return; }
      const r = await getSiteApiMetrics(channelId).catch(() => null);
      if (stop) return;
      if (r) { setM(r); setErr(false); } else setErr(true);
      timer = setTimeout(tick, live ? 2000 : 15000);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [channelId, live, active]);

  if (!m && err) return <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Telemetri okunamadı (Redis erişilemiyor olabilir).</div>;
  if (!m) return <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><RefreshCw className="size-4 animate-spin" /> Yükleniyor…</div>;

  const w = m.last60s;
  const errRate = w.calls > 0 ? Math.round((w.errors / w.calls) * 100) : 0;
  const serverErrRate = w.calls > 0 ? Math.round((w.serverErrors / w.calls) * 100) : 0;
  const clientErrRate = w.calls > 0 ? Math.round((w.clientErrors / w.calls) * 100) : 0;
  const idle = m.last5m.calls === 0;
  // Otomatik yorum: SUNUCU hatası/timeout (5xx/ağ) = site yükü; 4xx = kimlik/yapılandırma (site yükü DEĞİL).
  const verdict = idle
    ? { tone: "muted", icon: <Activity className="size-4" />, text: "Son 5 dakikada bu siteye hiç REST API çağrısı yapılmadı — bu andaki yavaşlık uygulamadan kaynaklanmıyor (başka bir yük ya da hosting olabilir)." }
    : serverErrRate >= 15
      ? { tone: "bad", icon: <AlertTriangle className="size-4" />, text: `Site isteklerin %${serverErrRate}'ine sunucu hatası/zaman aşımı (5xx/ağ) veriyor — muhtemelen aşırı yük altında (DB/kaynak sınırı). Eş zamanlı tepe: ${m.peakConcurrency60s}.` }
      : w.p95Ms >= 2500
        ? { tone: "bad", icon: <AlertTriangle className="size-4" />, text: `Site isteklere YAVAŞ yanıt veriyor (p95 ${ms(w.p95Ms)}). Eş zamanlı çağrı tepe: ${m.peakConcurrency60s}. Yük azaltılırsa site rahatlar.` }
        : clientErrRate >= 30
          ? { tone: "warn", icon: <Gauge className="size-4" />, text: `İsteklerin %${clientErrRate}'i 4xx (kimlik/yetki ya da bulunamadı) — bu SİTE YÜKÜ değil, kimlik/yapılandırma sorunu olabilir. Son çağrılar listesinden durum kodlarına bak.` }
          : w.p95Ms >= 800
            ? { tone: "warn", icon: <Gauge className="size-4" />, text: `Yanıt süreleri biraz yüksek (p95 ${ms(w.p95Ms)}) ama kabul edilebilir. Yük: ${fmt(m.callsPerMin)} çağrı/dk.` }
            : { tone: "good", icon: <CheckCircle2 className="size-4" />, text: `Site sağlıklı yanıt veriyor (p95 ${ms(w.p95Ms)}, ${fmt(m.callsPerMin)} çağrı/dk). Uygulama kaynaklı bir yavaşlık görünmüyor.` };
  const verdictCls = verdict.tone === "bad" ? "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200"
    : verdict.tone === "warn" ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
    : verdict.tone === "good" ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
    : "border-border bg-muted/40 text-muted-foreground";
  const maxEpCalls = Math.max(1, ...m.endpoints.map((e) => e.calls));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className={`inline-block size-2 rounded-full ${live ? "animate-pulse bg-emerald-500" : "bg-muted-foreground"}`} />
            Canlı REST API Yükü
          </div>
          <div className="text-xs text-muted-foreground">{m.origin} · son 5 dk penceresi · 2 sn'de bir yenilenir</div>
        </div>
        <button type="button" onClick={() => setLive((v) => !v)} className="rounded border px-2 py-1 text-xs hover:bg-accent">
          {live ? "Duraklat" : "Devam et"}
        </button>
      </div>

      <div className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${verdictCls}`}>
        <span className="mt-0.5 shrink-0">{verdict.icon}</span><span>{verdict.text}</span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Stat icon={<Zap className="size-3.5" />} label="Hız (son 1 dk)" value={`${fmt(m.callsPerMin)}`} sub="çağrı/dk" />
        <Stat icon={<Activity className="size-3.5" />} label="Son 10 sn" value={fmt(m.last10s.calls)} sub={`çağrı · ~${fmt(m.last10s.calls * 6)}/dk`} />
        <Stat icon={<Layers className="size-3.5" />} label="Eş zamanlı tepe" value={m.peakConcurrency60s} sub="son 1 dk" />
        <Stat icon={<Timer className="size-3.5" />} label="Gecikme (1 dk)" value={ms(w.avgMs)} sub={`p95 ${ms(w.p95Ms)} · en yük ${ms(w.maxMs)}`} valueClass={latColor(w.avgMs)} />
        <Stat icon={<AlertTriangle className="size-3.5" />} label="Hata (1 dk)" value={`%${errRate}`} sub={`${fmt(w.serverErrors)} sunucu · ${fmt(w.clientErrors)} 4xx`} valueClass={serverErrRate > 0 ? "text-red-600 dark:text-red-400" : errRate > 0 ? "text-amber-600 dark:text-amber-400" : ""} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border">
          <div className="border-b px-3 py-2 text-sm font-medium">Endpoint kırılımı <span className="text-xs font-normal text-muted-foreground">(son 5 dk · {fmt(m.last5m.calls)} çağrı)</span></div>
          {m.endpoints.length === 0 ? <p className="p-3 text-sm text-muted-foreground">Kayıt yok.</p> : (
            <ul className="divide-y">
              {m.endpoints.map((e) => (
                <li key={e.ep} className="px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono">{e.ep}</span>
                    <span className="tabular-nums text-muted-foreground">{fmt(e.calls)} çağrı · <span className={latColor(e.avgMs)}>ort {ms(e.avgMs)}</span>{e.errors > 0 && <span className="text-red-600 dark:text-red-400"> · {fmt(e.errors)} hata</span>}</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary/60" style={{ width: `${Math.round((e.calls / maxEpCalls) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border">
          <div className="border-b px-3 py-2 text-sm font-medium">Son çağrılar</div>
          {m.recent.length === 0 ? <p className="p-3 text-sm text-muted-foreground">Son 5 dakikada çağrı yok.</p> : (
            <ul className="max-h-72 divide-y overflow-auto">
              {m.recent.map((r, i) => {
                const lbl = r.pid ? m.labels?.[r.pid] : undefined;
                return (
                  <li key={i} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                    <span className="w-16 shrink-0 tabular-nums text-muted-foreground">{clock(r.t)}</span>
                    <Badge variant="outline" className="shrink-0 px-1 py-0 text-[10px]">{r.m}</Badge>
                    {lbl
                      ? <span className="min-w-0 flex-1 truncate" title={`${lbl.name}${lbl.sku ? " · SKU " + lbl.sku : ""} — ${r.ep} #${r.pid}`}>{lbl.name || `Ürün #${r.pid}`}{lbl.sku && <span className="text-muted-foreground"> · {lbl.sku}</span>}</span>
                      : <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">{r.ep}{r.pid ? ` #${r.pid}` : ""}</span>}
                    <span className={`shrink-0 tabular-nums ${statusColor(r.s)}`}>{r.s === 0 ? "ERR" : r.s}</span>
                    <span className={`w-16 shrink-0 text-right tabular-nums ${latColor(r.ms)}`}>{ms(r.ms)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Telemetri yalnız uygulamanın (web + arka plan işçisi) bu siteye yaptığı REST çağrılarını ölçer — ziyaretçi
        trafiğini değil. Yüksek <strong>eş zamanlı tepe</strong> + yüksek <strong>p95 gecikme</strong> = uygulama
        siteyi zorluyor demektir; o an bir toplu işlem (yayın/senkron) varsa eş zamanlılığı düşürmek siteyi rahatlatır.
      </p>
    </div>
  );
}
