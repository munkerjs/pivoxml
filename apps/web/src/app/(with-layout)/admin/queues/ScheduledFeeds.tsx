"use client";
import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { getScheduledFeeds, toggleSchedule, runFeedNow, type ScheduledRow } from "./actions";

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("tr-TR") : "—");

export function ScheduledFeeds() {
  const [rows, setRows] = useState<ScheduledRow[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => { setRows(await getScheduledFeeds()); }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, [refresh]);

  const onToggle = async (id: string, enabled: boolean) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, scheduleStatus: enabled } : r)));
    try { await toggleSchedule(id, enabled); toast.success(enabled ? "Zamanlama açıldı" : "Zamanlama kapatıldı"); await refresh(); }
    catch { toast.error("İşlem başarısız"); await refresh(); }
  };

  const onRun = async (id: string) => {
    setBusy(true);
    try { const r = await runFeedNow(id); r.ok ? toast.success("Kuyruğa alındı") : toast.error(r.error ?? "Hata"); }
    catch { toast.error("İşlem başarısız"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Cron ifadesi tanımlı tüm feed&apos;ler (tüm müşteriler).</p>
        <Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="size-4" /> Yenile</Button>
      </div>
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Feed</th>
                  <th className="px-3 py-2 font-medium">Müşteri</th>
                  <th className="px-3 py-2 font-medium">Cron</th>
                  <th className="px-3 py-2 font-medium">Son Çalışma</th>
                  <th className="px-3 py-2 font-medium">Sonraki Çalışma</th>
                  <th className="px-3 py-2 font-medium">Aktif</th>
                  <th className="px-3 py-2 text-right font-medium">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Zamanlanmış feed yok.</td></tr>}
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/30">
                    <td className="px-3 py-2 font-medium">{r.name}{!r.status && <Badge variant="secondary" className="ml-2">Feed pasif</Badge>}</td>
                    <td className="px-3 py-2 text-muted-foreground">{r.tenantName ?? "—"}</td>
                    <td className="px-3 py-2 font-mono text-xs">{r.cronExpr}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{fmt(r.lastRunAt)}</td>
                    <td className="px-3 py-2 text-xs">{r.scheduleStatus && r.status ? fmt(r.nextRunAt) : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2"><Switch checked={r.scheduleStatus} onCheckedChange={(v) => onToggle(r.id, v)} /></td>
                    <td className="px-3 py-2 text-right">
                      <Button variant="ghost" size="sm" disabled={busy} onClick={() => onRun(r.id)} title="Şimdi çalıştır"><Play className="size-4" /> Şimdi</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
