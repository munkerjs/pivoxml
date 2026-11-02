"use client";
import React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { ReconcileItemRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { fetchReconcileReport, listReportSiteChannels, bulkAdoptReportSiteOnly, bulkIncreaseMargin, getReportScanDates } from "./reconcileReportActions";

const tl = (v: string | null) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : "₺" + n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }); };
const pct = (v: string | null) => { const n = v == null ? NaN : Number(v); return isNaN(n) ? "—" : `%${n.toFixed(1)}`; };

export function ReconcileReportGrid({ kind }: { kind: "siteonly" | "loss" }) {
  const [channels, setChannels] = React.useState<{ id: string; name: string }[]>([]);
  const [channelSel, setChannelSel] = React.useState("");          // "Uygula"ya basılınca aktifleşen değer
  const [channelDraft, setChannelDraft] = React.useState("");       // offcanvas'taki taslak
  const [reloadKey, setReloadKey] = React.useState(0);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [addPct, setAddPct] = React.useState("10");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  const [scans, setScans] = React.useState<{ channelName: string; scannedAt: string }[]>([]);
  React.useEffect(() => { listReportSiteChannels().then(setChannels).catch(() => {}); getReportScanDates().then(setScans).catch(() => {}); }, []);

  const fetcher = React.useCallback(
    (q: DataGridQuery) => fetchReconcileReport(q, kind, channelSel || undefined),
    [kind, channelSel],
  );

  const refresh = React.useCallback(() => setReloadKey((k) => k + 1), []);

  const runAdopt = async () => {
    if (selIds.length === 0 || busy) return;
    setBusy(true); setMsg(null);
    const r = await bulkAdoptReportSiteOnly(selIds);
    setBusy(false);
    setMsg(r.ok ? `${r.created ?? 0} ürün manuel karta çevrildi.` : (r.error ?? "Hata."));
    if (r.ok) { setSelIds([]); refresh(); }
  };

  const runMargin = async () => {
    const p = Number(addPct.replace(",", "."));
    if (selIds.length === 0 || busy) return;
    if (!(p > 0)) { setMsg("Geçerli bir artış yüzdesi girin."); return; }
    setBusy(true); setMsg(null);
    const r = await bulkIncreaseMargin(selIds, p);
    setBusy(false);
    setMsg(r.ok ? `${r.updated ?? 0} ürünün marjı +%${p} artırıldı${r.skipped ? `, ${r.skipped} satır atlandı (devralınmamış)` : ""}. Yeni fiyat kanallara gönderiliyor.` : (r.error ?? "Hata."));
    if (r.ok) { setSelIds([]); refresh(); }
  };

  const columns = React.useMemo<ColumnDef<ReconcileItemRow, unknown>[]>(() => {
    const nameCell = ({ row }: { row: { original: ReconcileItemRow } }) => {
      const r = row.original;
      const label = <span className="block max-w-[260px] truncate">{r.wooName}</span>;
      return r.adoptedMscId
        ? <Link href={`/msc/${r.adoptedMscId}`} className="text-primary hover:underline">{label}</Link>
        : label;
    };
    const base: ColumnDef<ReconcileItemRow, unknown>[] = [
      { accessorKey: "channelName", header: "Site", enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{row.original.channelName ?? "—"}</span> },
      { accessorKey: "wooName", header: "Ürün", cell: nameCell },
      { accessorKey: "sku", header: "SKU", enableSorting: false, cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku || "—"}</span> },
      { accessorKey: "wooPrice", header: "Site Fiyatı", cell: ({ row }) => <span className="tabular-nums">{tl(row.original.wooPrice)}</span> },
    ];
    if (kind === "loss") base.push(
      { accessorKey: "feedName", header: "Havuz Ürünü", enableSorting: false, cell: ({ row }) => <span className="block max-w-[220px] truncate text-muted-foreground">{row.original.feedName ?? "—"}</span> },
      { accessorKey: "costTry", header: "Net Maliyet", cell: ({ row }) => <span className="tabular-nums">{tl(row.original.costTry)}</span> },
      { accessorKey: "marginPct", header: "Marj", cell: ({ row }) => <span className="tabular-nums font-semibold text-destructive">{pct(row.original.marginPct)}</span> },
    );
    base.push({ accessorKey: "wooStock", header: "Stok", enableSorting: false, cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{row.original.wooStock ?? "—"}</span> });
    return base;
  }, [kind]);

  const filtersSlot = (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">Site</label>
      <select
        value={channelDraft}
        onChange={(e) => setChannelDraft(e.target.value)}
        className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
      >
        <option value="">Tüm siteler</option>
        {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>
  );

  const stale = scans.some((x) => Date.now() - new Date(x.scannedAt).getTime() > 7 * 864e5);
  return (
    <div className="space-y-3">
      {scans.length > 0 && (
        <p className={`rounded-md border px-3 py-2 text-xs ${stale ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300" : "text-muted-foreground"}`}>
          Son devralma taraması: {scans.map((x) => `${x.channelName} ${new Date(x.scannedAt).toLocaleDateString("tr-TR")}`).join(" · ")}.
          {stale && <> Veriler bir haftadan eski — güncel liste için ilgili sitede <strong>Site &gt; Devralma &gt; Siteyi Tara</strong> yapın.</>}
        </p>
      )}
      {selIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="font-medium">{selIds.length} ürün seçili</span>
          {kind === "siteonly" ? (
            <button
              onClick={runAdopt}
              disabled={busy}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
            >
              {busy ? "İşleniyor…" : "Seçilenleri Manuel Ürün Yap"}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground">Marjı</span>
              <input
                type="number" min="0" step="0.5" value={addPct}
                onChange={(e) => setAddPct(e.target.value)}
                className="h-8 w-16 rounded-md border border-input bg-background px-2 text-sm"
              />
              <span className="text-muted-foreground">puan artır</span>
              <button
                onClick={runMargin}
                disabled={busy}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {busy ? "İşleniyor…" : "Uygula"}
              </button>
            </div>
          )}
          <button onClick={() => setSelIds([])} className="text-xs text-muted-foreground hover:underline">Seçimi temizle</button>
        </div>
      )}
      {msg && <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{msg}</div>}
      <DataGrid<ReconcileItemRow>
        columns={columns}
        fetcher={fetcher}
        getRowId={(r) => r.id}
        searchPlaceholder="Ürün / SKU ara…"
        reloadKey={reloadKey}
        enableSelection
        onSelectionChange={setSelIds}
        filtersSlot={filtersSlot}
        activeFilterCount={channelSel ? 1 : 0}
        onApplyFilters={() => { setChannelSel(channelDraft); }}
        onClearFilters={() => { setChannelDraft(""); setChannelSel(""); }}
      />
    </div>
  );
}
