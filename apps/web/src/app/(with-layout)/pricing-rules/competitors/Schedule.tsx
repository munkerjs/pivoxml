"use client";
// Etkinlik ve Takvim: zamanlanmış çekimler (geri sayım) + olay kaydı (tür/site filtresi, sayfalama, seçili sil).
import React from "react";
import { toast } from "sonner";
import { CalendarClock, Clock, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { getSchedule, getScrapeLogs, deleteLogs, clearAllLogs, type ScheduleRow, type LogRow } from "./actions";
import { Pill, ago, cronLabel, until } from "./ui";

const KIND: Record<string, { label: string; tone: string }> = {
  price_change: { label: "Rakip fiyatı değişti", tone: "notice" },
  repriced: { label: "Fiyatımız ayarlandı", tone: "success" },
  fetch_error: { label: "Sayfa açılamadı", tone: "critical" },
  selector_miss: { label: "Fiyat okunamadı", tone: "warning" },
  run_summary: { label: "Çekim özeti", tone: "neutral" },
  position_lost: { label: "Rakip öne geçti", tone: "critical" },
  position_won: { label: "Birinciliği aldık", tone: "success" },
};
const PAGE = 50;

export function Schedule() {
  const [rows, setRows] = React.useState<ScheduleRow[] | null>(null);
  const [logs, setLogs] = React.useState<LogRow[] | null>(null);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [kind, setKind] = React.useState("");
  const [site, setSite] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [now, setNow] = React.useState(Date.now());
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    const [s, l] = await Promise.all([getSchedule(), getScrapeLogs()]);
    setRows(s); setLogs(l); setSel(new Set()); setLoading(false);
  }, []);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(id); }, []);
  React.useEffect(() => { setPage(0); }, [kind, site]);

  if (rows === null || logs === null) return <div className="space-y-3"><div className="vt-skel h-28 rounded-xl" /><div className="vt-skel h-72 rounded-xl" /></div>;

  const sites = [...new Set(logs.map((l) => l.targetName))].sort((a, b) => a.localeCompare(b, "tr"));
  const filtered = logs.filter((l) => (!kind || l.kind === kind) && (!site || l.targetName === site));
  const shown = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const kindCount = (k: string) => logs.filter((l) => l.kind === k && (!site || l.targetName === site)).length;
  const allChecked = shown.length > 0 && shown.every((l) => sel.has(l.id));
  const num = (v: string | null) => (v == null ? null : "₺" + Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  const delSelected = async () => {
    if (!sel.size || !(await confirmDialog({ title: `${sel.size} kayıt silinsin mi?`, danger: true, confirmText: "Sil" }))) return;
    const r = await deleteLogs([...sel]); if (r.ok) { toast.success(`${sel.size} kayıt silindi`); load(); }
  };
  const clearAll = async () => {
    if (!(await confirmDialog({ title: "Tüm olay kayıtları silinsin mi?", text: "Fiyat geçmişi grafikleri etkilenmez; yalnız bu listedeki kayıtlar silinir.", danger: true, confirmText: "Hepsini sil" }))) return;
    const r = await clearAllLogs(); if (r.ok) { toast.success("Kayıtlar temizlendi"); load(); }
  };

  return (
    <div className="space-y-5">
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-[var(--link)]" /> Zamanlanmış çekimler</h3>
          <Button size="sm" variant="ghost" onClick={load} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Yenile</Button>
        </div>
        {rows.length === 0 ? <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">Otomatik çekim yok. Rakip Siteler'de bir siteyi düzenleyip çekim sıklığı seçin.</p> : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-sm font-bold uppercase">{r.name.charAt(0)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5"><span className="truncate font-medium">{r.name}</span>{r.health === "failing" ? <Pill tone="critical">Sorunlu</Pill> : null}</div>
                  <div className="text-[11px] text-muted-foreground">{cronLabel(r.cron)} · son {ago(r.lastRunAt)}</div>
                </div>
                <div className="text-right">
                  {r.scheduleActive && r.nextRunAt
                    ? <><div className="flex items-center justify-end gap-1 text-sm font-semibold tabular-nums"><Clock className="size-3.5 text-[var(--link)]" />{until(r.nextRunAt, now)}</div><div className="text-[11px] text-muted-foreground">sonraki çekim</div></>
                    : <Pill tone="neutral">Duraklatıldı</Pill>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Olay kaydı <span className="font-normal text-muted-foreground">({filtered.length.toLocaleString("tr-TR")})</span></h3>
          <div className="flex max-w-full overflow-x-auto rounded-lg border bg-card p-0.5 [scrollbar-width:none]">
            <button type="button" onClick={() => setKind("")} className={cn("shrink-0 rounded-md px-2.5 py-1 text-xs", !kind ? "bg-muted font-semibold" : "text-muted-foreground")}>Tümü</button>
            {Object.entries(KIND).map(([k, m]) => kindCount(k) > 0 && (
              <button key={k} type="button" onClick={() => setKind(k)} className={cn("shrink-0 rounded-md px-2.5 py-1 text-xs whitespace-nowrap", kind === k ? "bg-muted font-semibold" : "text-muted-foreground")}>{m.label} <span className="opacity-70">{kindCount(k)}</span></button>
            ))}
          </div>
          {sites.length > 1 && (
            <select aria-label="Rakip site" value={site} onChange={(e) => setSite(e.target.value)} className="h-8 rounded-md border border-input bg-card px-2 text-xs">
              <option value="">Tüm siteler</option>{sites.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" disabled={sel.size === 0} onClick={delSelected}><Trash2 className="size-4" /> Seçilenleri sil{sel.size ? ` (${sel.size})` : ""}</Button>
            <Button size="sm" variant="ghost" disabled={logs.length === 0} onClick={clearAll} className="text-destructive">Tümünü temizle</Button>
          </div>
        </div>
        {filtered.length === 0 ? <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">Kayıt yok.</p> : (
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b bg-muted/40 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Sayfadakileri seç" checked={allChecked} onChange={() => setSel((s) => { const n = new Set(s); shown.forEach((l) => (allChecked ? n.delete(l.id) : n.add(l.id))); return n; })} className="size-4" /></th>
                  <th className="px-3 py-2">Olay</th><th className="px-3 py-2">Site</th><th className="px-3 py-2">Ayrıntı</th><th className="px-3 py-2 text-right">Değişim</th><th className="px-3 py-2">Zaman</th>
                </tr></thead>
                <tbody className="divide-y">
                  {shown.map((l) => {
                    const m = KIND[l.kind] ?? { label: l.kind, tone: "neutral" };
                    const o = num(l.oldValue), n = num(l.newValue);
                    const down = l.oldValue != null && l.newValue != null && Number(l.newValue) < Number(l.oldValue);
                    return (
                      <tr key={l.id} className={cn("hover:bg-muted/30", sel.has(l.id) && "bg-[color-mix(in_srgb,var(--link)_6%,transparent)]")}>
                        <td className="px-3 py-2"><input type="checkbox" aria-label="Seç" checked={sel.has(l.id)} onChange={() => setSel((s) => { const x = new Set(s); if (x.has(l.id)) x.delete(l.id); else x.add(l.id); return x; })} className="size-4" /></td>
                        <td className="px-3 py-2"><Pill tone={m.tone}>{m.label}</Pill></td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{l.targetName}</td>
                        <td className="max-w-md truncate px-3 py-2 text-xs text-muted-foreground" title={l.message}>{l.message}</td>
                        <td className="px-3 py-2 text-right text-xs whitespace-nowrap tabular-nums">
                          {o && <span className="text-muted-foreground line-through">{o}</span>}{o && n && " → "}
                          {n && <span className={cn("font-semibold", o && (down ? "text-[var(--sev-success)]" : "text-[var(--sev-critical)]"))}>{n}</span>}
                        </td>
                        <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground" title={new Date(l.createdAt).toLocaleString("tr-TR")}>{ago(l.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="flex items-center justify-end gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
                <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Önceki</Button>
                <span className="tabular-nums">{page + 1} / {pages}</span>
                <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Sonraki</Button>
              </div>
            )}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">Son 300 kayıt gösterilir.</p>
      </section>
    </div>
  );
}
