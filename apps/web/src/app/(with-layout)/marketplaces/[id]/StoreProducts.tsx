"use client";
// Pazaryerindeki TÜM ürünler (mağaza aynası). Liste 30 dk'da bir arka planda tazelenir; sayfa açılınca eskiyse
// kendiliğinden yenilenir, "Yenile" anında çeker. Her ürünün panel bağlantısı (bağlı / öneri / yok) ve buybox durumu gösterilir;
// eşleştirince paneldeki fiyat/stok o ürüne gider.
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import type { MpBuyboxFilter, MpStoreFilter, MpStoreRow, MpStoreStatus, MscPublishTarget } from "@velocity/db";
import { AlertTriangle, ArrowRight, Crown, ExternalLink, Link2, Loader2, PackageCheck, RefreshCw, Search, Sparkles, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { Pill, ago } from "../../pricing-rules/competitors/ui";
import {
  getMpStoreOverview, listMpStoreGridAction, matchMpStoreProduct, matchStrongSuggestions, previewMpMatch, refreshMpStoreAction, searchMatchCards,
  unlinkMpStoreProduct, type MpMatchPreview, type MpStoreOverview,
} from "./storeActions";

const money = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺");
const failMsg = "İşlem tamamlanamadı — sayfayı yenileyip tekrar deneyin.";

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
const MATCH_KIND: Record<string, string> = { barcode: "barkod aynı", sku: "stok kodu / SKU aynı", name: "ad benzer" };

type Quick = "all" | "on_sale" | "out_of_stock" | "off_sale" | "archived" | "problem" | "pending";
const QUICK: { key: Quick; label: string }[] = [
  { key: "all", label: "Tümü" }, { key: "on_sale", label: "Satışta" }, { key: "out_of_stock", label: "Stok yok" },
  { key: "off_sale", label: "Satışta değil" }, { key: "archived", label: "Arşivde" }, { key: "problem", label: "Sorunlu" }, { key: "pending", label: "Onay bekliyor" },
];
export type MpStorePick = Quick | "linked" | "unlinked" | "pool" | "bb_won" | "bb_lost";

/** Üst özet + tazeleme durumu (MarketplaceDetail başlığı ile ürün listesi aynı veriyi paylaşır). */
export function useMpStore(channelId: string, enabled = true) {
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
  React.useEffect(() => {
    if (!enabled) return;
    load().then((o) => { if (o?.sync?.runningSince) { startedRef.current = Date.now(); setRefreshing(true); } else refresh(false); });
  }, [load, refresh, enabled]);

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

  return { ov, refreshing, refresh: () => refresh(true), tick, reload: () => { load(); setTick((x) => x + 1); } };
}
type Store = ReturnType<typeof useMpStore>;

export function MpStoreHeader({ store, mpLabel, onPick }: { store: Store; mpLabel: string; onPick?: (q: MpStorePick) => void }) {
  const s = store.ov?.summary, sync = store.ov?.sync;
  const hasBuybox = !!s && s.buyboxWon + s.buyboxLost + s.buyboxSingle > 0;
  const tiles: { key: MpStorePick; label: string; value: number | undefined; tone?: string; hint?: string }[] = [
    { key: "all", label: `${mpLabel}'daki ürün`, value: s?.total },
    { key: "on_sale", label: "Satışta", value: s?.byStatus.on_sale ?? 0, tone: "text-[var(--sev-success-fg)]" },
    { key: "off_sale", label: "Satışta değil", value: (s?.byStatus.off_sale ?? 0) + (s?.byStatus.out_of_stock ?? 0) },
    { key: "problem", label: "Sorunlu", value: s?.problem, tone: s?.problem ? "text-[var(--sev-critical-fg)]" : undefined, hint: "Kilitli, kara listede ya da reddedilen" },
    ...(hasBuybox ? [
      { key: "bb_won" as const, label: "Buybox bizde", value: s?.buyboxWon, tone: "text-[var(--sev-success-fg)]", hint: `Başka satıcıların da olduğu ürünlerde birinciyiz (ayrıca ${s?.buyboxSingle ?? 0} üründe tek satıcıyız)` },
      { key: "bb_lost" as const, label: "Buybox rakipte", value: s?.buyboxLost, tone: s?.buyboxLost ? "text-[var(--sev-critical-fg)]" : undefined },
    ] : []),
    { key: "linked", label: "Panelle eşleşmiş", value: s?.linked },
    { key: "pool", label: "Eşleştirme önerisi", value: s?.pool, tone: s?.pool ? "text-[var(--sev-notice-fg)]" : undefined, hint: "Barkodu ya da stok kodu paneldeki bir kartla aynı" },
    { key: "unlinked", label: "Eşleşmemiş", value: s ? s.none + s.pool : undefined },
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-9">
        {tiles.map((t) => (
          <button key={t.key} type="button" onClick={() => onPick?.(t.key)} disabled={!onPick} title={t.hint}
            className="rounded-lg border bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted/40 disabled:hover:bg-card">
            <div className="truncate text-[11px] text-muted-foreground">{t.label}</div>
            <div className={cn("text-xl font-semibold tabular-nums", t.tone)}>{t.value == null ? <span className="text-muted-foreground">—</span> : t.value.toLocaleString("tr-TR")}</div>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {store.refreshing
          ? <span className="inline-flex items-center gap-1.5"><Loader2 className="size-3.5 animate-spin" /> {mpLabel}&apos;dan ürünler okunuyor…{s?.total ? ` (${s.total.toLocaleString("tr-TR")})` : ""}</span>
          : <span>{sync?.syncedAt ? `Son güncelleme ${ago(sync.syncedAt)} · 30 dakikada bir kendiliğinden yenilenir` : "Liste henüz okunmadı"}</span>}
        {sync?.error && !store.refreshing && <span className="inline-flex items-center gap-1 text-[var(--sev-critical-fg)]" title={sync.error}><AlertTriangle className="size-3.5" /> Son yenileme hatalı: {sync.error.slice(0, 120)}</span>}
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2" disabled={store.refreshing} onClick={store.refresh}>
          <RefreshCw className={cn("size-3.5", store.refreshing && "animate-spin")} /> Yenile
        </Button>
      </div>
    </div>
  );
}

export interface MpStoreView { quick: Quick; link: MpStoreFilter["link"] | ""; buybox: MpBuyboxFilter | "" }
/** Üst kutucuk tıklaması → liste görünümü. */
export function pickToView(k: MpStorePick): MpStoreView {
  if (k === "linked" || k === "unlinked" || k === "pool") return { quick: "all", link: k, buybox: "" };
  if (k === "bb_won") return { quick: "all", link: "", buybox: "won" };
  if (k === "bb_lost") return { quick: "all", link: "", buybox: "lost" };
  return { quick: k, link: "", buybox: "" };
}

export function StoreProducts({ channelId, mpLabel, store, view, setView }: {
  channelId: string; mpLabel: string; store: Store; view: MpStoreView; setView: (v: MpStoreView) => void;
}) {
  const [draft, setDraft] = React.useState<MpStoreFilter>({});
  const [applied, setApplied] = React.useState<MpStoreFilter>({});
  const [match, setMatch] = React.useState<{ row: MpStoreRow; mscId?: string } | null>(null);
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const filter = React.useMemo<MpStoreFilter>(() => ({
    ...applied, status: view.quick === "all" ? undefined : view.quick, link: view.link || undefined,
    buybox: view.buybox || undefined,
  }), [applied, view]);
  const fetcher = React.useCallback((q: DataGridQuery) => listMpStoreGridAction(channelId, q, filter), [channelId, filter]);
  const s = store.ov?.summary;
  const hasBuybox = !!s && s.buyboxWon + s.buyboxLost + s.buyboxSingle > 0;
  const count = (k: Quick) => k === "all" ? s?.total : k === "problem" ? s?.problem : s?.byStatus[k as MpStoreStatus] ?? 0;
  const activeCount = (applied.brand ? 1 : 0) + (applied.category ? 1 : 0) + (applied.minPrice != null ? 1 : 0) + (applied.maxPrice != null ? 1 : 0) + (applied.minStock != null ? 1 : 0) + (applied.maxStock != null ? 1 : 0);

  const unlink = React.useCallback(async (r: MpStoreRow) => {
    if (!(await confirmDialog({ text: `“${r.title || r.barcode}” ile paneldeki kartın eşleşmesi kaldırılsın mı? ${mpLabel}'daki ürüne dokunulmaz; yalnızca panelden fiyat/stok gönderimi durur.`, confirmText: "Eşleşmeyi kaldır" }))) return;
    try {
      const res = await unlinkMpStoreProduct(channelId, r.barcode);
      if (res.ok) { toast.success("Eşleşme kaldırıldı."); store.reload(); } else toast.error(res.error ?? failMsg);
    } catch { toast.error(failMsg); }
  }, [channelId, mpLabel, store]);

  const bulkStrong = async () => {
    if (!s?.pool) return;
    if (!(await confirmDialog({
      title: "Önerileri toplu eşleştir",
      text: `Barkodu ya da stok kodu paneldeki bir kartla birebir aynı olan ${s.pool.toLocaleString("tr-TR")} ürün eşleştirilecek ve paneldeki fiyat ile stok bu ürünlere ${mpLabel}'a gönderilecek. Aynı karta iki ürün önerildiyse o ürünler atlanır. Ad benzerliğiyle gelen öneriler bu işleme dahil değildir; onları tek tek onaylayın.`,
      confirmText: "Eşleştir ve gönder",
    }))) return;
    setBulkBusy(true);
    try {
      const r = await matchStrongSuggestions(channelId);
      if (r.ok) toast.success(`${r.linked} ürün eşleştirildi, ${r.sent} ürünün fiyat/stoğu gönderildi${r.failed ? `, ${r.failed} ürün atlandı` : ""}.`);
      else toast.error(r.error ?? failMsg);
      store.reload();
    } catch { toast.error(failMsg); } finally { setBulkBusy(false); }
  };

  const columns = React.useMemo<ColumnDef<MpStoreRow, unknown>[]>(() => [
    { id: "image", header: "", enableSorting: false, cell: ({ row }) => row.original.image
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={row.original.image} alt="" loading="lazy" className="size-11 rounded border bg-white object-contain" /> : <div className="size-11 rounded border bg-muted" /> },
    { id: "title", accessorKey: "title", header: "Ürün", cell: ({ row }) => {
      const r = row.original;
      return (
        <div className="max-w-[380px] min-w-[220px]">
          <div className="flex items-center gap-1">
            <span className="truncate font-medium" title={r.title || r.mscName || ""}>{r.title || r.mscName || "—"}</span>
            {r.productUrl && <a href={r.productUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 text-muted-foreground hover:text-foreground" title={`${mpLabel}'da aç`}><ExternalLink className="size-3.5" /></a>}
          </div>
          <div className="truncate text-xs text-muted-foreground">{[r.brand, r.category].filter(Boolean).join(" · ") || " "}</div>
          <div className="truncate font-mono text-[11px] text-muted-foreground">{r.barcode}{r.stockCode ? ` · ${r.stockCode}` : ""}</div>
        </div>
      );
    } },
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
    { id: "buybox", header: "Buybox", cell: ({ row }) => <BuyboxCell r={row.original} /> },
    { id: "commission", header: "Komisyon", cell: ({ row }) => <span className="tabular-nums text-xs">{row.original.commission != null ? `%${row.original.commission.toLocaleString("tr-TR")}` : "—"}</span> },
    { id: "status", header: "Durum", enableSorting: false, cell: ({ row }) => {
      const st = MP_STATUS[row.original.status] ?? { label: row.original.status, tone: "neutral" };
      return <div className="space-y-0.5"><Pill tone={st.tone} title={row.original.statusReason ?? undefined}>{st.label}</Pill>
        {row.original.statusReason && <div className="max-w-[170px] truncate text-[11px] text-muted-foreground" title={row.original.statusReason}>{row.original.statusReason}</div>}</div>;
    } },
    { id: "panel", header: "Panel eşleşmesi", enableSorting: false, cell: ({ row }) => {
      const r = row.original;
      if (r.link === "linked") return (
        <div className="min-w-[200px] space-y-0.5 text-xs">
          <div className="flex items-center gap-1.5">
            <Link href={`/msc/${r.mscId}`} className="inline-flex min-w-0 items-center gap-1 font-medium text-[var(--link)] hover:underline" title={r.mscName ?? ""}><PackageCheck className="size-3.5 shrink-0" /><span className="truncate">{r.mscName ?? "Kart"}</span></Link>
            <button type="button" onClick={() => unlink(r)} className="shrink-0 text-muted-foreground hover:text-[var(--sev-critical-fg)]" title="Eşleşmeyi kaldır"><Unlink className="size-3.5" /></button>
          </div>
          {r.lastError
            ? <div className="max-w-[240px] truncate text-[var(--sev-critical-fg)]" title={r.lastError}>Son gönderim hatalı: {r.lastError}</div>
            : r.panelPrice != null
              ? <div className={cn("text-muted-foreground", r.salePrice != null && Math.abs(r.panelPrice - r.salePrice) > 0.01 && "text-[var(--sev-warning-fg)]")} title="Panelden en son gönderilen fiyat / stok">Gönderilen: {money(r.panelPrice)} · {r.panelStock ?? "—"} adet</div>
              : <div className="text-muted-foreground">Gönderim bekliyor</div>}
        </div>
      );
      if (r.suggestion) {
        const sg = r.suggestion;
        return (
          <div className="min-w-[220px] space-y-1 text-xs">
            <div className="flex items-center gap-1 text-[var(--sev-notice-fg)]"><Sparkles className="size-3.5 shrink-0" /><span className="truncate font-medium" title={sg.name}>{sg.name}</span></div>
            <div className="text-muted-foreground">Öneri: {MATCH_KIND[sg.kind]}{sg.kind === "name" && sg.score != null ? ` (%${Math.round(sg.score * 100)})` : ""}{!sg.published && " · işlem bekleyen kart"}</div>
            <div className="flex gap-1.5">
              <Button type="button" size="sm" className="h-7 px-2 text-xs" onClick={() => setMatch({ row: r, mscId: sg.mscId })}><Link2 className="size-3.5" /> Eşleştir</Button>
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setMatch({ row: r })}>Başka kart</Button>
            </div>
          </div>
        );
      }
      return <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setMatch({ row: r })}><Search className="size-3.5" /> Kart seç</Button>;
    } },
    { id: "modified", header: "Son değişiklik", cell: ({ row }) => <span className="whitespace-nowrap text-xs text-muted-foreground">{row.original.modifiedAt ? new Date(row.original.modifiedAt).toLocaleDateString("tr-TR") : "—"}</span> },
  ], [mpLabel, unlink]);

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
  const sel = "h-9 rounded-md border border-input bg-transparent px-3 text-sm";
  return (
    <div className="space-y-3">
      <Modal open={!!match} onClose={() => setMatch(null)} title="Panel kartıyla eşleştir" className="max-w-2xl">
        {match && <MatchDialog channelId={channelId} mpLabel={mpLabel} row={match.row} initialMscId={match.mscId}
          onDone={(ok) => { setMatch(null); if (ok) store.reload(); }} />}
      </Modal>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap rounded-md border p-0.5 text-sm">
          {QUICK.filter((q) => q.key === "all" || q.key === view.quick || (count(q.key) ?? 0) > 0).map((q) => (
            <button key={q.key} type="button" onClick={() => setView({ ...view, quick: q.key })}
              className={cn("rounded px-2.5 py-1", view.quick === q.key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
              {q.label}{count(q.key) != null && <span className="ml-1 text-xs tabular-nums text-muted-foreground">{(count(q.key) ?? 0).toLocaleString("tr-TR")}</span>}
            </button>
          ))}
        </div>
        <select className={sel} value={view.link ?? ""} onChange={(e) => setView({ ...view, link: (e.target.value || "") as MpStoreView["link"] })}>
          <option value="">Eşleşme: tümü</option>
          <option value="linked">Panelle eşleşmiş</option>
          <option value="unlinked">Eşleşmemiş</option>
          <option value="pool">Eşleştirme önerisi var (barkod/SKU)</option>
          <option value="none">Panelde karşılığı bulunamadı</option>
        </select>
        {hasBuybox && (
          <select className={sel} value={view.buybox} onChange={(e) => setView({ ...view, buybox: (e.target.value || "") as MpStoreView["buybox"] })}>
            <option value="">Buybox: tümü</option>
            <option value="won">Buybox bizde (rakipli)</option>
            <option value="single">Tek satıcı bizsek</option>
            <option value="lost">Buybox rakipte</option>
            <option value="unknown">Buybox bilgisi yok</option>
          </select>
        )}
        {!!s?.pool && (
          <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={bulkBusy} onClick={bulkStrong}>
            {bulkBusy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Barkodu tutan {s.pool.toLocaleString("tr-TR")} öneriyi eşleştir
          </Button>
        )}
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

function BuyboxCell({ r }: { r: MpStoreRow }) {
  if (r.buyboxOrder == null) return <span className="text-xs text-muted-foreground">—</span>;
  if (r.buyboxOrder === 1) return (
    <div className="space-y-0.5 text-xs">
      <Pill tone="success"><Crown className="size-3" /> {r.buyboxMulti ? "Bizde" : "Tek satıcı"}</Pill>
      {r.buyboxMulti && r.buyboxSecond != null && <div className="text-muted-foreground tabular-nums" title="En yakın rakibin fiyatı">2.: {money(r.buyboxSecond)}</div>}
    </div>
  );
  const gap = r.salePrice != null && r.buyboxPrice != null ? r.salePrice - r.buyboxPrice : null;
  return (
    <div className="space-y-0.5 text-xs">
      <Pill tone="critical">{r.buyboxOrder}. sıradayız</Pill>
      <div className="tabular-nums text-muted-foreground" title="Buybox'ı kazanan fiyat">Kazanan: {money(r.buyboxPrice)}</div>
      {gap != null && gap > 0 && <div className="tabular-nums text-[var(--sev-critical-fg)]">+{money(gap)} pahalıyız</div>}
    </div>
  );
}

function MatchDialog({ channelId, mpLabel, row, initialMscId, onDone }: {
  channelId: string; mpLabel: string; row: MpStoreRow; initialMscId?: string; onDone: (ok: boolean) => void;
}) {
  const [mscId, setMscId] = React.useState<string | null>(initialMscId ?? null);
  const [preview, setPreview] = React.useState<MpMatchPreview | null>(null);
  const [q, setQ] = React.useState(initialMscId ? "" : (row.title || row.barcode));
  const [results, setResults] = React.useState<MscPublishTarget[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!mscId) { setPreview(null); return; }
    let alive = true;
    previewMpMatch(channelId, row.barcode, mscId).then((p) => { if (alive) setPreview(p); }).catch(() => { if (alive) setPreview({ ok: false, error: failMsg }); });
    return () => { alive = false; };
  }, [channelId, row.barcode, mscId]);

  const search = async () => {
    if (!q.trim()) return;
    setSearching(true);
    try { setResults(await searchMatchCards(channelId, q)); } catch { setResults([]); } finally { setSearching(false); }
  };
  React.useEffect(() => { if (!initialMscId) search(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const confirm = async () => {
    if (!mscId) return;
    setBusy(true);
    try {
      const r = await matchMpStoreProduct(channelId, row.barcode, mscId);
      if (!r.ok) { toast.error(r.error ?? failMsg); return; }
      if (r.sendError) toast.warning(`Eşleştirildi, ancak fiyat/stok gönderilemedi: ${r.sendError}`);
      else toast.success(r.sent ? `Eşleştirildi; fiyat ve stok ${mpLabel}'a gönderildi. Sonuç birkaç dakika içinde doğrulanır.` : "Eşleştirildi.");
      onDone(true);
    } catch { toast.error(failMsg); } finally { setBusy(false); }
  };

  const p = preview?.ok ? preview : null;
  const diff = p?.mp?.price != null && p.panel ? p.panel.price - p.mp.price : null;
  return (
    <div className="space-y-4">
      <div className="flex gap-3 rounded-lg border bg-muted/30 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {row.image ? <img src={row.image} alt="" className="size-14 rounded border bg-white object-contain" /> : <div className="size-14 rounded border bg-muted" />}
        <div className="min-w-0 text-sm">
          <div className="text-xs text-muted-foreground">{mpLabel} ürünü</div>
          <div className="font-medium">{row.title || row.barcode}</div>
          <div className="font-mono text-xs text-muted-foreground">{row.barcode}{row.stockCode ? ` · ${row.stockCode}` : ""}</div>
        </div>
      </div>

      {!initialMscId || !mscId ? (
        <div className="space-y-2">
          <Label>Paneldeki kartı arayın (ad, SKU ya da barkod)</Label>
          <div className="flex gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }} placeholder="ör. Edding 142" />
            <Button type="button" variant="outline" onClick={search} disabled={searching}>{searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara</Button>
          </div>
          {results && (
            <div className="max-h-64 divide-y overflow-y-auto rounded-md border">
              {results.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted-foreground">Kart bulunamadı.</p>}
              {results.map((c) => (
                <button key={c.id} type="button" onClick={() => setMscId(c.id)}
                  className={cn("flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted/50", mscId === c.id && "bg-muted")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.image ? <img src={c.image} alt="" className="size-9 rounded border bg-white object-contain" /> : <div className="size-9 rounded border bg-muted" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{c.name}</div>
                    <div className="truncate font-mono text-xs text-muted-foreground">{[c.sku, c.barcode].filter(Boolean).join(" · ") || "—"} · stok {c.stock}</div>
                  </div>
                  {c.barcode === row.barcode && <Pill tone="success">barkod aynı</Pill>}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {mscId && !preview && <div className="vt-skel h-28 rounded-lg" />}
      {preview && !preview.ok && <p className="text-sm text-[var(--sev-critical-fg)]">{preview.error}</p>}
      {p?.panel && p.mp && (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Şu an {mpLabel}&apos;da</div>
              <div className="text-lg font-semibold tabular-nums">{money(p.mp.price)}</div>
              <div className="text-xs text-muted-foreground">{p.mp.stock} adet stok</div>
            </div>
            <ArrowRight className="size-5 text-muted-foreground" />
            <div className="rounded-lg border border-[var(--brand-soft)] bg-[var(--brand-soft)]/30 p-3">
              <div className="truncate text-xs text-muted-foreground" title={p.panel.name}>Panel: {p.panel.name}</div>
              <div className="text-lg font-semibold tabular-nums">{money(p.panel.price)}</div>
              <div className="text-xs text-muted-foreground">{p.panel.stock} adet stok</div>
            </div>
          </div>
          {diff != null && Math.abs(diff) >= 0.01 && (
            <p className={cn("flex items-start gap-1.5 text-xs", Math.abs(diff) / Math.max(1, p.mp.price ?? 1) > 0.2 ? "text-[var(--sev-critical-fg)]" : "text-[var(--sev-warning-fg)]")}>
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              Eşleştirince {mpLabel}&apos;daki fiyat {money(p.mp.price)} → {money(p.panel.price)} olacak ({diff > 0 ? "+" : ""}{money(diff)}).
              {Math.abs(diff) / Math.max(1, p.mp.price ?? 1) > 0.2 && " Fark büyük; doğru kartı seçtiğinizden emin olun."}
            </p>
          )}
          <p className="text-xs text-muted-foreground">Bundan sonra kartın fiyat ve stoğu değiştikçe {mpLabel}&apos;a da gönderilir (Ayarlar &gt; Gönderim zamanlamasına göre). {mpLabel}&apos;da yeni ürün açılmaz.</p>
        </div>
      )}

      <div className="flex justify-between gap-2">
        {initialMscId && mscId ? <Button type="button" variant="ghost" onClick={() => { setMscId(null); setQ(row.title || row.barcode); setResults(null); }}>Başka kart seç</Button> : <span />}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="button" disabled={!p?.panel || busy} onClick={confirm}>{busy && <Loader2 className="size-4 animate-spin" />} Eşleştir ve gönder</Button>
        </div>
      </div>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label className="text-xs">{label}</Label>{children}</div>;
}

export type { Quick as MpStoreQuick };
