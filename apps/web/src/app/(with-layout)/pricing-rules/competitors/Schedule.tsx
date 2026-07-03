"use client";
import React from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw, Clock, Trash2, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getSchedule, getScrapeLogs, deleteLogs, clearAllLogs, type ScheduleRow, type LogRow } from "./actions";

const KIND: Record<string, { label: string; cls: string }> = {
  fetch_error: { label: "Erişim hatası", cls: "bg-red-500/15 text-red-600" },
  selector_miss: { label: "Selector eşleşmedi", cls: "bg-amber-500/15 text-amber-600" },
  price_change: { label: "Fiyat değişimi", cls: "bg-blue-500/15 text-blue-600" },
  repriced: { label: "Yeniden fiyatlandı", cls: "bg-emerald-500/15 text-emerald-600" },
  run_summary: { label: "Çalıştırma özeti", cls: "bg-muted text-muted-foreground" },
};

function countdown(nextIso: string, now: number): string {
  const ms = new Date(nextIso).getTime() - now;
  if (ms <= 0) return "şimdi";
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
  if (h > 0) return `${h} sa ${m % 60} dk`;
  if (m > 0) return `${m} dk ${Math.floor((ms % 60000) / 1000)} sn`;
  return `${Math.floor(ms / 1000)} sn`;
}

export function Schedule() {
  const [rows, setRows] = React.useState<ScheduleRow[] | null>(null);
  const [logs, setLogs] = React.useState<LogRow[] | null>(null);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [now, setNow] = React.useState(Date.now());

  const load = React.useCallback(async () => {
    const [s, l] = await Promise.all([getSchedule(), getScrapeLogs()]);
    setRows(s); setLogs(l); setSel(new Set());
  }, []);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allChecked = !!logs && logs.length > 0 && sel.size === logs.length;
  const toggleAll = () => setSel(allChecked ? new Set() : new Set((logs ?? []).map((l) => l.id)));
  const delSelected = async () => { if (!sel.size) return; const r = await deleteLogs([...sel]); if (r.ok) { toast.success(`${sel.size} log silindi`); load(); } };
  const clearAll = async () => { if (!confirm("Tüm loglar silinsin mi?")) return; const r = await clearAllLogs(); if (r.ok) { toast.success("Loglar temizlendi"); load(); } };

  if (rows === null || logs === null) return <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("tr-TR") : "—");

  return (
    <div className="space-y-6">
      {/* Çalışma takvimi */}
      <div>
        <div className="mb-2 flex items-center justify-between"><h3 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-primary" /> Çalışma Takvimi</h3><Button size="sm" variant="ghost" onClick={load}><RefreshCw className="size-4" /> Yenile</Button></div>
        {rows.length === 0 ? <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Zamanlanmış çekim yok. Rakip Siteler&apos;de cron + &quot;Zamanlama aktif&quot; ayarlayın.</p> : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2 font-medium">Rakip Site</th><th className="px-3 py-2 font-medium">Cron</th><th className="px-3 py-2 font-medium">Son Çalışma</th><th className="px-3 py-2 font-medium">Sıradaki</th><th className="px-3 py-2 font-medium">Kalan</th><th className="px-3 py-2 font-medium">Durum</th></tr></thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2 font-medium">{r.name}</td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.cron}</td>
                    <td className="px-3 py-2 text-muted-foreground">{fmt(r.lastRunAt)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{r.scheduleActive ? fmt(r.nextRunAt) : <Badge variant="secondary">Zamanlama kapalı</Badge>}</td>
                    <td className="px-3 py-2">{r.scheduleActive && r.nextRunAt ? <span className="inline-flex items-center gap-1 font-medium tabular-nums"><Clock className="size-3.5 text-primary" />{countdown(r.nextRunAt, now)}</span> : "—"}</td>
                    <td className="px-3 py-2">{r.health === "failing" ? <Badge variant="destructive">Sorunlu</Badge> : <Badge variant="success">OK</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Loglar grid */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Loglar <span className="text-muted-foreground">({logs.length})</span></h3>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={sel.size === 0} onClick={delSelected}><Trash2 className="size-4" /> Seçili ({sel.size}) Sil</Button>
            <Button size="sm" variant="ghost" disabled={logs.length === 0} onClick={clearAll} className="text-destructive">Tümünü Temizle</Button>
          </div>
        </div>
        {logs.length === 0 ? <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Log yok.</p> : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr><th className="w-8 px-3 py-2"><input type="checkbox" checked={allChecked} onChange={toggleAll} className="size-4" /></th><th className="px-3 py-2 font-medium">Tür</th><th className="px-3 py-2 font-medium">Rakip Site</th><th className="px-3 py-2 font-medium">Mesaj</th><th className="px-3 py-2 text-right font-medium">Değer</th><th className="px-3 py-2 font-medium">Zaman</th></tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((l) => {
                  const m = KIND[l.kind] ?? { label: l.kind, cls: "bg-muted text-muted-foreground" };
                  const num = (v: string | null) => (v == null ? null : Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
                  return (
                    <tr key={l.id} className={`hover:bg-muted/20 ${sel.has(l.id) ? "bg-primary/5" : ""}`}>
                      <td className="px-3 py-2"><input type="checkbox" checked={sel.has(l.id)} onChange={() => toggle(l.id)} className="size-4" /></td>
                      <td className="px-3 py-2"><span className={`rounded px-1.5 py-0.5 text-xs font-medium ${m.cls}`}>{m.label}</span></td>
                      <td className="px-3 py-2 text-muted-foreground">{l.targetName}</td>
                      <td className="px-3 py-2 max-w-md truncate text-xs text-muted-foreground" title={l.message}>{l.message}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-right text-xs">{num(l.oldValue) != null && <span className="text-muted-foreground line-through">{num(l.oldValue)}</span>}{num(l.oldValue) != null && num(l.newValue) != null && " → "}{num(l.newValue) != null && <span className="font-medium">{num(l.newValue)}</span>}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-xs text-muted-foreground">{new Date(l.createdAt).toLocaleString("tr-TR")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
