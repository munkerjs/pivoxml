"use client";
// Platform feed erişim günlüğü: feed adresini hangi bot/user-agent ne zaman okudu, ne döndü.
import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { FeedHitRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { botLabel } from "@/lib/siteFeeds/agents";
import { listFeedHitsAction, summarizeFeedHitsAction } from "../actions";

type Summary = Awaited<ReturnType<typeof summarizeFeedHitsAction>>;
const RANGES = [{ v: "1h", label: "Son 1 saat" }, { v: "24h", label: "Son 24 saat" }, { v: "7d", label: "Son 7 gün" }, { v: "30d", label: "Son 30 gün" }, { v: "90d", label: "Son 90 gün" }];
const STATUS: Record<number, { label: string; cls: string }> = {
  200: { label: "200 İndirdi", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  304: { label: "304 Değişmemiş", cls: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  404: { label: "404 Kapalı", cls: "border-destructive/40 bg-destructive/10 text-destructive" },
};
const dt = (s: string) => new Date(s).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(0)} KB` : `${n} B`);
function ago(s: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(s).getTime()) / 60_000));
  if (m < 1) return "az önce"; if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60); if (h < 48) return `${h} saat önce`;
  return `${Math.round(h / 24)} gün önce`;
}
const sel = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

export function AccessLog({ feedId }: { feedId: string }) {
  const [bot, setBot] = React.useState("");
  const [range, setRange] = React.useState("7d");
  const [status, setStatus] = React.useState("");
  const [reload, setReload] = React.useState(0);
  const [sum, setSum] = React.useState<Summary | null>(null);
  const ref = React.useRef({ bot, range, status });
  ref.current = { bot, range, status };
  React.useEffect(() => { summarizeFeedHitsAction(feedId, range).then(setSum).catch(() => setSum([])); }, [feedId, range, reload]);
  const fetcher = React.useCallback((q: DataGridQuery) => listFeedHitsAction(feedId, q, ref.current), [feedId]);
  const pick = (k: string) => { setBot(bot === k ? "" : k); setReload((x) => x + 1); };

  const columns = React.useMemo<ColumnDef<FeedHitRow, unknown>[]>(() => [
    { accessorKey: "createdAt", header: "Zaman", enableSorting: true, cell: ({ row }) => <span className="whitespace-nowrap text-xs tabular-nums" title={ago(row.original.createdAt)}>{dt(row.original.createdAt)}</span> },
    { accessorKey: "bot", header: "Okuyan", enableSorting: true, cell: ({ row }) => <span className="whitespace-nowrap font-medium">{botLabel(row.original.bot)}</span> },
    { accessorKey: "status", header: "Sonuç", enableSorting: true, cell: ({ row }) => { const s = STATUS[row.original.status]; return <span className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium ${s?.cls ?? ""}`}>{s?.label ?? row.original.status}</span>; } },
    { accessorKey: "bytes", header: "Boyut", enableSorting: true, cell: ({ row }) => <span className="whitespace-nowrap text-xs tabular-nums">{row.original.bytes ? size(row.original.bytes) : "—"}{row.original.gzip && row.original.bytes ? <span className="ml-1 text-muted-foreground">gzip</span> : null}</span> },
    { accessorKey: "ms", header: "Süre", enableSorting: true, cell: ({ row }) => <span className="text-xs tabular-nums">{row.original.ms != null ? `${row.original.ms} ms` : "—"}</span> },
    { accessorKey: "ip", header: "IP", enableSorting: true, cell: ({ row }) => <span className="font-mono text-xs">{row.original.ip ?? "—"}</span> },
    { accessorKey: "userAgent", header: "User-Agent", enableSorting: true, cell: ({ row }) => <span className="line-clamp-2 max-w-lg break-all font-mono text-[11px] text-muted-foreground" title={row.original.userAgent}>{row.original.userAgent || "—"}</span> },
  ], []);

  return (
    <div className="space-y-3">
      {sum && sum.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {sum.map((b) => (
            <button key={b.bot} type="button" onClick={() => pick(b.bot)}
              className={`rounded-xl border bg-card p-3 text-left transition-colors ${bot === b.bot ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{botLabel(b.bot)}</span>
                <span className="text-xs text-muted-foreground" title={dt(b.last)}>{ago(b.last)}</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                <b className="tabular-nums text-foreground">{b.hits.toLocaleString("tr-TR")}</b> okuma · {size(b.bytes)} indirildi
                {b.notModified > 0 && <> · {b.notModified} değişmemiş (304)</>}{b.notFound > 0 && <span className="text-destructive"> · {b.notFound} hata</span>}
                {b.ips > 1 && <> · {b.ips} farklı IP</>}
              </div>
              <div className="mt-1 truncate font-mono text-[10px] text-muted-foreground" title={b.lastUa}>{b.lastUa || "—"}</div>
            </button>
          ))}
        </div>
      ) : <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{sum ? "Bu aralıkta feed adresi hiç okunmamış." : "Yükleniyor…"}</p>}
      <DataGrid<FeedHitRow>
        columns={columns} fetcher={fetcher} getRowId={(r) => r.id} reloadKey={reload} searchPlaceholder="User-agent veya IP ara…"
        defaultSort={[{ id: "createdAt", desc: true }]}
        toolbarExtra={({ resetPage }) => (
          <>
            <select className={sel} value={bot} onChange={(e) => { setBot(e.target.value); resetPage(); setReload((x) => x + 1); }}>
              <option value="">Tüm okuyucular</option>
              {(sum ?? []).map((b) => <option key={b.bot} value={b.bot}>{botLabel(b.bot)}</option>)}
            </select>
            <select className={sel} value={status} onChange={(e) => { setStatus(e.target.value); resetPage(); setReload((x) => x + 1); }}>
              <option value="">Tüm sonuçlar</option><option value="200">200 İndirdi</option><option value="304">304 Değişmemiş</option><option value="404">404 Kapalı</option>
            </select>
            <select className={sel} value={range} onChange={(e) => { setRange(e.target.value); resetPage(); setReload((x) => x + 1); }}>{RANGES.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}</select>
          </>
        )}
      />
      <p className="text-[11px] text-muted-foreground">Feed adresine yapılan her istek kaydedilir (90 gün). Okuyan, user-agent'tan tanınır (Google Merchant, Googlebot, Meta, Akakçe…). “304 Değişmemiş”: okuyucu elindeki kopyanın güncel olduğunu sordu, feed değişmediği için yeniden indirmedi. “404 Kapalı”: feed kapalıyken okunmaya çalışıldı.</p>
    </div>
  );
}
