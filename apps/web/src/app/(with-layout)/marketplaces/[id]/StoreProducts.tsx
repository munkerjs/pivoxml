"use client";
// Pazaryerindeki TÜM ürünler (mağaza aynası). Liste 30 dk'da bir arka planda tazelenir; sayfa açılınca eskiyse
// kendiliğinden yenilenir, "Yenile" anında çeker. Her ürünün panel bağlantısı (bağlı / panelde var / yok) gösterilir.
import React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { MpStoreFilter, MpStoreRow, MpStoreStatus } from "@velocity/db";
import { AlertTriangle, ExternalLink, Link2, Loader2, PackageCheck, PackageX, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { cn } from "@/lib/utils";
import { Pill, ago } from "../../pricing-rules/competitors/ui";
import { getMpStoreOverview, listMpStoreGridAction, refreshMpStoreAction, type MpStoreOverview } from "./storeActions";

const money = (n: number | null) => (n == null ? "—" : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺");

export const MP_STATUS: Record<MpStoreStatus, { label: string; tone: string }> = {
  on_sale: { label: "Satışta", tone: "success" },
  out_of_stock: { label: "Stok yok", tone: "warning" },
  off_sale: { label: "Satışta değil", tone: "neutral" },
  archived: { label: "Arşivde", tone: "neutral" },
  locked: { label: "Kilitli", tone: "critical" },
  blacklisted: { label: "Kara listede", tone: "critical" },
  rejected: { label: "Reddedildi", tone: "critical" },
  pending: { label: "Onay bekliyor", tone: "notice" },
};

type Quick = "all" | "on_sale" | "out_of_stock" | "off_sale" | "archived" | "problem" | "pending";
const QUICK: { key: Quick; label: string }[] = [
  { key: "all", label: "Tümü" }, { key: "on_sale", label: "Satışta" }, { key: "out_of_stock", label: "Stok yok" },
  { key: "off_sale", label: "Satışta değil" }, { key: "archived", label: "Arşivde" }, { key: "problem", label: "Sorunlu" }, { key: "pending", label: "Onay bekliyor" },
];

/** Üst özet + tazeleme durumu: MarketplaceDetail başlığında da kullanılır (aynı veri). */
export function useMpStore(channelId: string) {
  const [ov, setOv] = React.useState<MpStoreOverview | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [tick, setTick] = React.useState(0); // grid'i yeniden yükle
  const startedRef = React.useRef<number | null>(null);

  const load = React.useCallback(async () => {
    const o = await getMpStoreOverview(channelId).catch(() => null);
    if (o) setOv(o);
    return o;
  }, [channelId]);

  const refresh = React.useCallback(async (force: boolean) => {
    const r = await refreshMpStoreAction(channelId, force).catch(() => null);
    if (r?.started || (force && r?.ok)) { startedRef.current = Date.now(); setRefreshing(true); }
  }, [channelId]);

  // Açılışta yükle; liste hiç yoksa ya da 30 dk'dan eskiyse kendiliğinden tazele.
  React.useEffect(() => { load().then((o) => { if (o?.sync?.runningSince) { startedRef.current = Date.now(); setRefreshing(true); } else refresh(false); }); }, [load, refresh]);

  // Tazelenirken 3 sn'de bir durum; bitince (yeni zaman damgası, çalışmıyor) grid'i yenile.
  React.useEffect(() => {
    if (!refreshing) return;
    const t = setInterval(async () => {
      const o = await load();
      const since = startedRef.current ?? 0;
      const done = o && !o.sync?.runningSince && ((o.sync?.syncedAt && Date.parse(o.sync.syncedAt) >= since - 5000) || (o.sync?.errorAt && Date.parse(o.sync.errorAt) >= since - 5000));
      if (done || Date.now() - since > 10 * 60_000) { setRefreshing(false); setTick((x) => x + 1); }
      else if (o?.sync?.runningSince) setTick((x) => x + 1); // sayfa sayfa yazıldıkça liste dolsun
    }, 3000);
    return () => clearInterval(t);
  }, [refreshing, load]);

  return { ov, refreshing, refresh: () => refresh(true), tick };
}

export function MpStoreHeader({ store, mpLabel, onPick }: { store: ReturnType<typeof useMpStore>; mpLabel: string; onPick?: (q: Quick | "linked" | "unlinked") => void }) {
  const s = store.ov?.summary, sync = store.ov?.sync;
  const tiles: { key: Quick | "linked" | "unlinked"; label: string; value: number | undefined; tone?: string }[] = [
    { key: "all", label: `${mpLabel}'daki ürün`, value: s?.total },
    { key: "on_sale", label: "Satışta", value: s?.byStatus.on_sale ?? 0, tone: "text-[var(--sev-success-fg)]" },
    { key: "out_of_stock", label: "Stok yok", value: s?.byStatus.out_of_stock ?? 0, tone: "text-[var(--sev-warning-fg)]" },
    { key: "off_sale", label: "Satışta değil", value: (s?.byStatus.off_sale ?? 0) + (s?.byStatus.archived ?? 0) },
    { key: "problem", label: "Sorunlu", value: s?.problem, tone: s?.problem ? "text-[var(--sev-critical-fg)]" : undefined },
    { key: "linked", label: "Panelle bağlı", value: s?.linked },
    { key: "unlinked", label: "Panele bağlı değil", value: s ? s.none + s.pool : undefined },
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {tiles.map((t) => (
          <button key={t.key} type="button" onClick={() => onPick?.(t.key)} disabled={!onPick}
            className="rounded-lg border bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted/40 disabled:hover:bg-card">
            <div className="truncate text-[11px] text-muted-foreground">{t.label}</div>
            <div className={cn("text-xl font-semibold tabular-nums", t.tone)}>{t.value == null ? <span className="text-muted-foreground">—</span> : t.value.toLocaleString("tr-TR")}</div>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {store.refreshing
          ? <span className="inline-flex items-center gap-1.5"><Loader2 className="size-3.5 animate-spin" /> {mpLabel}'dan ürünler okunuyor…{s?.total ? ` (${s.total.toLocaleString("tr-TR")})` : ""}</span>
          : <span>{sync?.syncedAt ? `Son güncelleme ${ago(sync.syncedAt)} · 30 dakikada bir kendiliğinden yenilenir` : "Liste henüz okunmadı"}</span>}
        {sync?.error && !store.refreshing && <span className="inline-flex items-center gap-1 text-[var(--sev-critical-fg)]" title={sync.error}><AlertTriangle className="size-3.5" /> Son yenileme hatalı: {sync.error.slice(0, 120)}</span>}
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" disabled={store.refreshing} onClick={store.refresh}>
          <RefreshCw className={cn("size-3.5", store.refreshing && "animate-spin")} /> Yenile
        </Button>
      </div>
    </div>
  );
}

export function StoreProducts({ channelId, mpLabel, store, quick, setQuick, link, setLink }: {
  channelId: string; mpLabel: string; store: ReturnType<typeof useMpStore>;
  quick: Quick; setQuick: (q: Quick) => void; link: MpStoreFilter["link"] | ""; setLink: (l: MpStoreFilter["link"] | "") => void;
}) {
  const [draft, setDraft] = React.useState<MpStoreFilter>({});
  const [applied, setApplied] = React.useState<MpStoreFilter>({});
  const filter = React.useMemo<MpStoreFilter>(() => ({
    ...applied, status: quick === "all" ? undefined : quick, link: link || undefined,
  }), [applied, quick, link]);
  const fetcher = React.useCallback((q: DataGridQuery) => listMpStoreGridAction(channelId, q, filter), [channelId, filter]);
  const s = store.ov?.summary;
  const count = (k: Quick) => k === "all" ? s?.total : k === "problem" ? s?.problem : s?.byStatus[k as MpStoreStatus] ?? 0;
  const activeCount = (applied.brand ? 1 : 0) + (applied.category ? 1 : 0) + (applied.minPrice != null ? 1 : 0) + (applied.maxPrice != null ? 1 : 0) + (applied.minStock != null ? 1 : 0) + (applied.maxStock != null ? 1 : 0);

  const columns = React.useMemo<ColumnDef<MpStoreRow, unknown>[]>(() => [
    { id: "image", header: "", enableSorting: false, cell: ({ row }) => row.original.image
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={row.original.image} alt="" loading="lazy" className="size-10 rounded border bg-white object-contain" /> : <div className="size-10 rounded border bg-muted" /> },
    { id: "title", accessorKey: "title", header: "Ürün", cell: ({ row }) => {
      const r = row.original;
      return (
        <div className="max-w-[340px] min-w-[200px]">
          <div className="flex items-center gap-1">
            <span className="truncate font-medium" title={r.title || r.mscName || ""}>{r.title || r.mscName || "—"}</span>
            {r.productUrl && <a href={r.productUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 text-muted-foreground hover:text-foreground" title={`${mpLabel}'da aç`}><ExternalLink className="size-3.5" /></a>}
          </div>
          <div className="truncate text-xs text-muted-foreground">{[r.brand, r.category].filter(Boolean).join(" · ") || " "}</div>
        </div>
      );
    } },
    { id: "barcode", header: "Barkod / Stok kodu", enableSorting: false, cell: ({ row }) => (
      <div className="font-mono text-xs leading-5"><div>{row.original.barcode}</div><div className="text-muted-foreground">{row.original.stockCode ?? "—"}</div></div>
    ) },
    { id: "price", header: "Fiyat", cell: ({ row }) => {
      const r = row.original;
      return (
        <div className="text-right tabular-nums">
          <div className="font-medium">{money(r.salePrice)}</div>
          {r.listPrice != null && r.salePrice != null && r.listPrice > r.salePrice && <div className="text-xs text-muted-foreground line-through">{money(r.listPrice)}</div>}
        </div>
      );
    } },
    { id: "stock", header: "Stok", cell: ({ row }) => <span className={cn("tabular-nums", row.original.quantity === 0 && "text-[var(--sev-warning-fg)]")}>{row.original.quantity.toLocaleString("tr-TR")}</span> },
    { id: "commission", header: "Komisyon", cell: ({ row }) => <span className="tabular-nums text-xs">{row.original.commission != null ? `%${row.original.commission.toLocaleString("tr-TR")}` : "—"}</span> },
    { id: "status", header: "Durum", enableSorting: false, cell: ({ row }) => {
      const st = MP_STATUS[row.original.status] ?? { label: row.original.status, tone: "neutral" };
      return <div className="space-y-0.5"><Pill tone={st.tone} title={row.original.statusReason ?? undefined}>{st.label}</Pill>
        {row.original.statusReason && <div className="max-w-[180px] truncate text-[11px] text-muted-foreground" title={row.original.statusReason}>{row.original.statusReason}</div>}</div>;
    } },
    { id: "panel", header: "Panel", enableSorting: false, cell: ({ row }) => {
      const r = row.original;
      if (r.link === "linked") return (
        <div className="space-y-0.5 text-xs">
          <Link href={`/msc/${r.mscId}`} className="inline-flex items-center gap-1 font-medium text-[var(--link)] hover:underline"><PackageCheck className="size-3.5" /> Bağlı</Link>
          {r.lastError && <div className="max-w-[200px] truncate text-[var(--sev-critical-fg)]" title={r.lastError}>Son gönderim hatalı</div>}
          {!r.lastError && r.panelPrice != null && r.salePrice != null && Math.abs(r.panelPrice - r.salePrice) > 0.01 && <div className="text-muted-foreground" title="Panelden son gönderilen fiyat">Panel: {money(r.panelPrice)}</div>}
        </div>
      );
      if (r.link === "pool") return <Link href={`/msc/${r.mscId}`} className="inline-flex items-center gap-1 text-xs text-[var(--sev-notice-fg)] hover:underline" title="Panelde aynı barkodlu kart var ama bu pazaryerine bağlı değil — Devralma ile bağlayabilirsiniz"><Link2 className="size-3.5" /> Panelde var</Link>;
      return <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><PackageX className="size-3.5" /> Panelde yok</span>;
    } },
    { id: "modified", header: "Son değişiklik", cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{row.original.modifiedAt ? new Date(row.original.modifiedAt).toLocaleDateString("tr-TR") : "—"}</span> },
  ], [mpLabel]);

  const facets = store.ov?.summary;
  const filtersSlot = (
    <>
      <FilterField label="Marka"><SearchSelect value={draft.brand ?? ""} onChange={(v) => setDraft((d) => ({ ...d, brand: v || undefined }))} allLabel="Tümü" options={(facets?.brands ?? []).map((b) => ({ value: b, label: b }))} /></FilterField>
      <FilterField label="Kategori"><SearchSelect value={draft.category ?? ""} onChange={(v) => setDraft((d) => ({ ...d, category: v || undefined }))} allLabel="Tümü" options={(facets?.categories ?? []).map((c) => ({ value: c, label: c }))} /></FilterField>
      <div className="grid grid-cols-2 gap-3">
        {([["minPrice", "Min. fiyat"], ["maxPrice", "Maks. fiyat"], ["minStock", "Min. stok"], ["maxStock", "Maks. stok"]] as const).map(([k, l]) => (
          <FilterField key={k} label={l}><Input type="number" min="0" value={draft[k] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value === "" ? undefined : Number(e.target.value) }))} /></FilterField>
        ))}
      </div>
    </>
  );

  const empty = store.ov && !store.ov.summary.total;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap rounded-md border p-0.5 text-sm">
          {QUICK.filter((q) => q.key === "all" || q.key === quick || (count(q.key) ?? 0) > 0).map((q) => (
            <button key={q.key} type="button" onClick={() => setQuick(q.key)}
              className={cn("rounded px-2.5 py-1", quick === q.key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
              {q.label}{count(q.key) != null && <span className="ml-1 text-xs tabular-nums text-muted-foreground">{(count(q.key) ?? 0).toLocaleString("tr-TR")}</span>}
            </button>
          ))}
        </div>
        <select className="h-9 rounded-md border border-input bg-transparent px-3 text-sm" value={link ?? ""} onChange={(e) => setLink((e.target.value || "") as MpStoreFilter["link"] | "")}>
          <option value="">Panel: tümü</option>
          <option value="linked">Panelle bağlı</option>
          <option value="unlinked">Panele bağlı değil</option>
          <option value="pool">Panelde var, bağlı değil</option>
          <option value="none">Panelde yok</option>
        </select>
      </div>
      {empty && !store.refreshing
        ? <div className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">
            {store.ov?.sync?.error ? `${mpLabel} ürünleri okunamadı: ${store.ov.sync.error}` : `${mpLabel} mağazanızda ürün bulunamadı.`}
            <div className="mt-3"><Button size="sm" variant="outline" onClick={store.refresh}><RefreshCw className="size-4" /> Yeniden dene</Button></div>
          </div>
        : <DataGrid<MpStoreRow>
            columns={columns}
            fetcher={fetcher}
            getRowId={(r) => r.barcode}
            reloadKey={store.tick}
            defaultSort={[{ id: "modified", desc: true }]}
            searchPlaceholder="Ürün adı, barkod, stok kodu, marka ara…"
            enableColumnToggle
            filtersSlot={filtersSlot}
            activeFilterCount={activeCount}
            onApplyFilters={() => setApplied(draft)}
            onClearFilters={() => { setDraft({}); setApplied({}); }}
          />}
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}

export type { Quick as MpStoreQuick };
