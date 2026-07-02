"use client";
import React, { useMemo, useState } from "react";
import { CalendarClock, Loader2, PauseCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/Modal";
import { getFeedSchedule, type FeedScheduleResult, type ScheduleFeedRow } from "./actions";

const PALETTE = [
  "bg-sky-500", "bg-emerald-500", "bg-violet-500", "bg-amber-500", "bg-rose-500",
  "bg-teal-500", "bg-indigo-500", "bg-pink-500", "bg-lime-600", "bg-cyan-500",
];
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

export function ScheduleCalendar() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<FeedScheduleResult | null>(null);

  const load = async () => {
    setLoading(true);
    try { setData(await getFeedSchedule(7)); } finally { setLoading(false); }
  };
  const onOpen = () => { setOpen(true); if (!data) load(); };

  const active = data?.feeds.filter((f) => !f.paused) ?? [];
  const paused = data?.feeds.filter((f) => f.paused) ?? [];
  const colorOf = useMemo(() => {
    const m = new Map<string, string>();
    active.forEach((f, i) => m.set(f.id, PALETTE[i % PALETTE.length]));
    return m;
  }, [active]);

  // Önümüzdeki 7 gün (bugün 00:00'dan başlayarak).
  const days = useMemo(() => {
    const base = new Date(); base.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => new Date(base.getTime() + i * 86400000));
  }, []);

  const cellFor = (feed: ScheduleFeedRow, day: Date): { times: string[]; count: number } => {
    const start = day.getTime(), endMs = start + 86400000;
    const times = feed.occurrences.filter((o) => { const t = new Date(o).getTime(); return t >= start && t < endMs; });
    return { times, count: times.length };
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={onOpen}>
        <CalendarClock className="size-4" /> Çalışma Takvimi
      </Button>

      <Modal open={open} onClose={() => setOpen(false)} title="Çalışma Takvimi" className="max-w-5xl">
        {loading && <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>}

        {!loading && data && active.length === 0 && paused.length === 0 && (
          <p className="py-12 text-center text-sm text-muted-foreground">Zamanlanmış feed yok. Bir feed&apos;i düzenleyip cron zamanı tanımlayın.</p>
        )}

        {!loading && data && (active.length > 0 || paused.length > 0) && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">Önümüzdeki 7 günde her feed&apos;in cron zamanına göre ne zaman tetikleneceği. (Sunucu saatiyle)</p>

            {active.length > 0 && (
              <>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {active.map((f) => (
                    <div key={f.id} className="flex items-center gap-1.5 text-sm">
                      <span className={`size-2.5 rounded-full ${colorOf.get(f.id)}`} />
                      <span className="font-medium">{f.name}</span>
                      {f.supplierName && <span className="text-xs text-muted-foreground">· {f.supplierName}</span>}
                      <span className="font-mono text-xs text-muted-foreground">{f.cronLabel}</span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-7">
                  {days.map((day) => {
                    const isToday = new Date().toDateString() === day.toDateString();
                    return (
                      <div key={day.toISOString()} className="rounded-md border">
                        <div className={`border-b px-2 py-1.5 text-center text-xs font-medium ${isToday ? "bg-primary/10 text-primary" : "bg-muted/40"}`}>
                          {day.toLocaleDateString("tr-TR", { weekday: "short" })}
                          <div className="text-[11px] text-muted-foreground">{day.toLocaleDateString("tr-TR", { day: "2-digit", month: "short" })}</div>
                        </div>
                        <div className="space-y-1.5 p-1.5">
                          {active.map((f) => {
                            const { times, count } = cellFor(f, day);
                            if (count === 0) return null;
                            return (
                              <div key={f.id} className="rounded bg-muted/40 px-1.5 py-1 text-[11px]">
                                <div className="flex items-center gap-1">
                                  <span className={`size-2 shrink-0 rounded-full ${colorOf.get(f.id)}`} />
                                  <span className="truncate font-medium" title={f.supplierName ? `${f.name} · ${f.supplierName}` : f.name}>{f.name}</span>
                                </div>
                                <div className="mt-0.5 font-mono text-muted-foreground">
                                  {count <= 6 ? times.map(hhmm).join(", ") : `günde ${count}× · ${hhmm(times[0])}–${hhmm(times[count - 1])}`}
                                </div>
                              </div>
                            );
                          })}
                          {active.every((f) => cellFor(f, day).count === 0) && (
                            <div className="py-2 text-center text-[11px] text-muted-foreground">—</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {paused.length > 0 && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-400">
                  <PauseCircle className="size-4" /> Duraklatılmış ({paused.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {paused.map((f) => (
                    <Badge key={f.id} variant="secondary" className="gap-1">
                      {f.name}{f.supplierName && <span className="opacity-70">· {f.supplierName}</span>} <span className="font-mono opacity-70">{f.cronLabel}</span>
                    </Badge>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">Zamanlaması kapalı — cron tanımlı ama tetiklenmez. Feed düzenleyip &quot;Zamanlama Durumu&quot;nu açın.</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
