"use client";
// Aktif oturumlar panosu: 10 sn'de bir canlı yenilenir; süre penceresi seçilebilir.
import React from "react";
import Link from "next/link";
import { Loader2, Users, Circle } from "lucide-react";
import type { ActiveSessionRow } from "@velocity/db";
import { Badge } from "@/components/ui/badge";
import { fetchActiveSessions } from "./actions";

const WINDOWS = [
  { minutes: 15, label: "Son 15 dk" },
  { minutes: 60, label: "Son 1 saat" },
  { minutes: 24 * 60, label: "Son 24 saat" },
];

function ago(d: Date | string): string {
  const sec = Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 1000));
  if (sec < 60) return `${sec} sn önce`;
  if (sec < 3600) return `${Math.floor(sec / 60)} dk önce`;
  return `${Math.floor(sec / 3600)} sa önce`;
}

export function SessionsBoard() {
  const [minutes, setMinutes] = React.useState(15);
  const [rows, setRows] = React.useState<ActiveSessionRow[] | null>(null);

  React.useEffect(() => {
    let alive = true;
    const load = () => fetchActiveSessions(minutes).then((r) => { if (alive) setRows(r); }).catch(() => {});
    load();
    const t = setInterval(load, 10_000);
    return () => { alive = false; clearInterval(t); };
  }, [minutes]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Users className="size-4" /> {rows ? `${rows.length} aktif oturum` : "Yükleniyor…"}
        </p>
        <div className="flex gap-1">
          {WINDOWS.map((w) => (
            <button key={w.minutes} type="button" onClick={() => setMinutes(w.minutes)}
              className={`rounded-md border px-2.5 py-1 text-xs ${minutes === w.minutes ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-accent"}`}>
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {rows === null ? (
        <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">Bu aralıkta aktif oturum yok.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Üye</th>
                <th className="px-3 py-2 font-medium">Müşteri</th>
                <th className="px-3 py-2 font-medium">Son Sayfa</th>
                <th className="px-3 py-2 font-medium">Son Görülme</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => {
                const online = Date.now() - new Date(r.updatedAt).getTime() < 2 * 60_000;
                return (
                  <tr key={r.userId}>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-2">
                        <Circle className={`size-2 ${online ? "fill-emerald-500 text-emerald-500" : "fill-muted-foreground/40 text-muted-foreground/40"}`} />
                        {r.email}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {r.tenantId
                        ? <Link href={`/admin/tenants/${r.tenantId}`} className="text-primary hover:underline">{r.tenantName ?? r.tenantId.slice(0, 8)}</Link>
                        : <Badge variant="outline">platform</Badge>}
                    </td>
                    <td className="px-3 py-2"><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{r.path || "—"}</code></td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{ago(r.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
