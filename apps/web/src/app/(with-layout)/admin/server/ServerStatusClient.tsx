"use client";
import React from "react";
import Link from "next/link";
import { Cpu, MemoryStick, HardDrive, Server, Radio, Info, ArrowRight } from "lucide-react";
import type { ServerStatus } from "@/lib/serverStats";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { fetchServerStatus } from "./actions";

const gb = (b: number) => `${(b / 1024 ** 3).toFixed(1)} GB`;
const mb = (b: number) => `${Math.round(b / 1024 ** 2)} MB`;
/** 3 gün 4 sa 12 dk */
const dur = (sec: number) => {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return [d ? `${d} gün` : "", h ? `${h} sa` : "", `${m} dk`].filter(Boolean).join(" ");
};
/** %70 sarı, %85 kırmızı — bakılmadan da anlaşılsın. */
const tone = (pct: number) => (pct >= 85 ? "bad" : pct >= 70 ? "warn" : "ok");
const BAR: Record<string, string> = { ok: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-destructive" };
const TXT: Record<string, string> = { ok: "text-emerald-600", warn: "text-amber-600", bad: "text-destructive" };

function Metric({ icon, title, pct, primary, secondary, note }: {
  icon: React.ReactNode; title: string; pct: number; primary: string; secondary?: string; note?: string;
}) {
  const t = tone(pct);
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm font-medium">{icon} {title}</span>
          <span className={`text-2xl font-bold tabular-nums ${TXT[t]}`}>%{pct}</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
          <div className={`h-full rounded-full transition-all duration-500 ${BAR[t]}`} style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
        <div className="text-sm tabular-nums">{primary}</div>
        {secondary && <div className="text-xs text-muted-foreground">{secondary}</div>}
        {note && <div className="text-[11px] text-muted-foreground">{note}</div>}
      </CardContent>
    </Card>
  );
}

export function ServerStatusClient({ initial }: { initial: ServerStatus }) {
  const [s, setS] = React.useState(initial);
  const [live, setLive] = React.useState(true);
  React.useEffect(() => {
    if (!live) return;
    const t = setInterval(() => { fetchServerStatus().then(setS).catch(() => {}); }, 5000);
    return () => clearInterval(t);
  }, [live]);

  // load / çekirdek: 1.0 = çekirdekler tam dolu. Yüzdeye çevirip aynı eşiklerle renklendir.
  const loadPct = Math.min(100, Math.round((s.cpu.load1 / Math.max(1, s.cpu.cores)) * 100));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {s.host.hostname} · {s.host.platform} {s.host.release} ({s.host.arch}) · Sunucu açık: <strong>{dur(s.host.uptimeSec)}</strong>
        </p>
        <Button variant={live ? "default" : "outline"} size="sm" onClick={() => setLive((v) => !v)}>
          <Radio className={`size-4 ${live ? "animate-pulse" : ""}`} /> {live ? "Canlı" : "Duraklatıldı"}
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Metric
          icon={<Cpu className="size-4 text-muted-foreground" />} title="İşlemci" pct={s.cpu.usagePct}
          primary={`${s.cpu.cores} çekirdek`}
          secondary={`Yük (1/5/15 dk): ${s.cpu.load1.toFixed(2)} · ${s.cpu.load5.toFixed(2)} · ${s.cpu.load15.toFixed(2)} → çekirdek başına %${loadPct}`}
          note={s.cpu.model}
        />
        <Metric
          icon={<MemoryStick className="size-4 text-muted-foreground" />} title="Bellek (RAM)" pct={s.mem.usedPct}
          primary={`${gb(s.mem.usedBytes)} / ${gb(s.mem.totalBytes)} kullanımda`}
          secondary={`${gb(s.mem.availableBytes)} kullanılabilir`}
          note={s.mem.source === "MemAvailable"
            ? "Kullanılabilir = MemAvailable (geri alınabilir önbellek dâhil — gerçek ölçüt)"
            : "Kaynak: os.freemem() (önbellek hariç — olduğundan dolu görünebilir)"}
        />
        {s.disk ? (
          <Metric
            icon={<HardDrive className="size-4 text-muted-foreground" />} title="Depolama" pct={s.disk.usedPct}
            primary={`${gb(s.disk.usedBytes)} / ${gb(s.disk.totalBytes)} kullanımda`}
            secondary={`${gb(s.disk.freeBytes)} boş`}
            note={`Ölçülen yol: ${s.disk.path}`}
          />
        ) : (
          <Card><CardContent className="pt-6 text-sm text-muted-foreground">Disk bilgisi okunamadı.</CardContent></Card>
        )}
      </div>

      <Card><CardContent className="pt-6">
        <p className="mb-3 flex items-center gap-2 text-sm font-medium"><Server className="size-4 text-muted-foreground" /> Uygulama Süreci (web)</p>
        <div className="grid gap-3 text-sm sm:grid-cols-4">
          <div><div className="text-xs text-muted-foreground">Node</div><div className="font-medium tabular-nums">{s.app.nodeVersion}</div></div>
          <div><div className="text-xs text-muted-foreground">Çalışma süresi</div><div className="font-medium tabular-nums">{dur(s.app.uptimeSec)}</div></div>
          <div><div className="text-xs text-muted-foreground">Bellek (RSS)</div><div className="font-medium tabular-nums">{mb(s.app.rssBytes)}</div></div>
          <div><div className="text-xs text-muted-foreground">Heap</div><div className="font-medium tabular-nums">{mb(s.app.heapUsedBytes)}</div></div>
        </div>
      </CardContent></Card>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 items-start gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-700 dark:text-sky-400">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            Değerler <strong>sunucunun (host) tamamına</strong> aittir — yalnız bu uygulamaya değil. VPS&apos;te çalışan
            Postgres, Redis, worker ve diğer her şey bu rakamlara dâhildir.
          </span>
        </div>
        <Link href="/admin/queues" className="sm:w-64">
          <Card className="h-full transition-colors hover:border-primary/50">
            <CardContent className="flex h-full items-center justify-between gap-2 py-4">
              <div>
                <div className="text-sm font-medium">Worker &amp; Kuyruklar</div>
                <div className="text-xs text-muted-foreground">Canlılık, işler, zamanlı görevler</div>
              </div>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
            </CardContent>
          </Card>
        </Link>
      </div>

      <p className="text-center text-[11px] text-muted-foreground">
        Son ölçüm: {new Date(s.at).toLocaleTimeString("tr-TR")} {live && <Badge variant="secondary" className="ml-1">5 sn&apos;de bir</Badge>}
      </p>
    </div>
  );
}
