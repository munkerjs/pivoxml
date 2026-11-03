"use client";
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import { Loader2, Send, RefreshCw, Trash2, ExternalLink, CheckCircle2, AlertTriangle, CornerDownRight } from "lucide-react";
import type { AffiliateListFacets, AffiliatePublicationGridRow } from "@velocity/db";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import { affiliateKindOf, PLATFORM_LABEL } from "@/lib/affiliate/platformKind";
import {
  publishAffiliateToSite, unpublishAffiliateFromSite, fetchAffiliatePublicationsPage, fetchAffiliatePublicationIds, getAffiliatePublicationPairsAction,
} from "../actions";
import { useGridFilters, compact, Field, Sel, DateRange, CategorySelect, BrandSelect, SelectionBar, useBatch, fmtDateTime, selectCls } from "../gridKit";
import { AffiliateProductPicker } from "../products/AffiliateProductPicker";

export interface SiteOpt { id: string; name: string; storeUrl: string }

const PUB_STATUS: Record<string, { label: string; cls: string }> = {
  published: { label: "Yayında", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  error: { label: "Hata", cls: "bg-red-500/10 text-red-700 dark:text-red-400" },
  removed: { label: "Kaldırıldı", cls: "bg-muted text-muted-foreground" },
};

/** Sitedeki ürünün yönetim (düzenle) bağlantısı. */
export const wooEditUrl = (storeUrl: string, id: number | null) => (id ? `${storeUrl.replace(/\/+$/, "")}/wp-admin/post.php?post=${id}&action=edit` : null);

interface Draft { [k: string]: string | boolean; status: string; channelId: string; platform: string; marketplace: string; categoryId: string; brandId: string; hasError: boolean; offerSeparate: boolean; dateField: string; dateFrom: string; dateTo: string }
const EMPTY: Draft = { status: "", channelId: "", platform: "", marketplace: "", categoryId: "", brandId: "", hasError: false, offerSeparate: false, dateField: "updated", dateFrom: "", dateTo: "" };
const toFilters = (d: Draft) => { const c = compact(d) as Record<string, unknown>; if (!d.dateFrom && !d.dateTo) delete c.dateField; return c; };

export function PublicationsManager({ sites, facets }: { sites: SiteOpt[]; facets: AffiliateListFacets }) {
  const f = useGridFilters<Draft>("affiliate:grid:publications", EMPTY);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const batch = useBatch();
  const eff = React.useMemo(() => toFilters(f.applied), [f.applied]);

  const act = async (row: AffiliatePublicationGridRow, kind: "update" | "remove") => {
    if (kind === "remove" && !(await confirmDialog({ text: `"${row.title}" ${row.channelName} sitesinden kaldırılsın mı? Ürün sitede çöpe taşınır.`, danger: true, confirmText: "Kaldır" }))) return;
    setBusyId(row.id);
    try {
      const r = kind === "update" ? await publishAffiliateToSite(row.productId, row.channelId) : await unpublishAffiliateFromSite(row.productId, row.channelId);
      if (!r.ok) toast.error(r.error);
      else if (r.data && !r.data.ok) toast.error(r.data.error ?? "İşlem başarısız");
      else toast.success(kind === "update" ? "Sitede güncellendi." : "Siteden kaldırıldı (çöpte).");
      f.reload();
    } finally { setBusyId(null); }
  };

  const bulk = async (kind: "update" | "remove") => {
    const pr = await getAffiliatePublicationPairsAction(selIds);
    if (!pr.ok) { toast.error(pr.error); return; }
    const pairs = (pr.data ?? []).filter((p) => kind === "update" || p.status !== "removed");
    if (kind === "remove" && !(await confirmDialog({ text: `${pairs.length} yayın sitelerinden kaldırılsın mı? Ürünler sitede çöpe taşınır.`, danger: true, confirmText: "Kaldır" }))) return;
    const res = await batch.run(kind === "update" ? "Sitede güncelleniyor" : "Siteden kaldırılıyor", pairs, async (p) => {
      const r = kind === "update" ? await publishAffiliateToSite(p.productId, p.channelId) : await unpublishAffiliateFromSite(p.productId, p.channelId);
      if (!r.ok) return `${p.title.slice(0, 40)} · ${p.channelName}: ${r.error}`;
      if (r.data && !r.data.ok) return `${p.title.slice(0, 40)} · ${p.channelName}: ${r.data.error ?? "başarısız"}`;
      return null;
    });
    if (res.errors.length) toast.warning(`${res.ok} tamam, ${res.errors.length} hata — ${res.errors.slice(0, 3).join(" · ")}`);
    else toast.success(`${res.ok} yayın ${kind === "update" ? "güncellendi" : "kaldırıldı"}.`);
    setSelIds([]); f.reload();
  };

  const columns = React.useMemo<ColumnDef<AffiliatePublicationGridRow, unknown>[]>(() => [
    {
      id: "product", header: "Ürün", enableSorting: true, enableHiding: false,
      cell: ({ row: { original: r } }) => (
        <Link href={`/affiliate/products/${r.productId}`} className="flex min-w-[240px] max-w-[420px] items-center gap-3 hover:underline">
          {r.image ? <img src={r.image} alt="" className="size-10 shrink-0 rounded border bg-white object-contain" loading="lazy" /> : <div className="size-10 shrink-0 rounded border bg-muted" />}
          <span className="min-w-0">
            <span className="line-clamp-2 text-sm font-medium">{r.title || r.externalId}</span>
            {r.isOffer && <span className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400" title="Bu ürün başka bir ürünün teklifi; sitede ayrıca kendi sayfası var"><CornerDownRight className="size-3" /> Teklif · ayrı sayfa</span>}
          </span>
        </Link>
      ),
    },
    { id: "asin", header: "Kimlik", enableSorting: true, cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{r.externalId}</span> },
    { id: "platform", header: "Platform", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-xs">{PLATFORM_LABEL[affiliateKindOf(r.marketplace)]} · {r.marketplace}</span> },
    { id: "site", header: "Site", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{r.channelName}</span> },
    {
      id: "status", header: "Durum", enableSorting: true,
      cell: ({ row: { original: r } }) => {
        const s = PUB_STATUS[r.status] ?? PUB_STATUS.error;
        return <Badge variant="secondary" className={s.cls} title={r.lastError ?? undefined}>{s.label}{r.status === "published" && r.lastError ? " · uyarı" : ""}</Badge>;
      },
    },
    { id: "error", header: "Son hata / uyarı", enableSorting: false, cell: ({ row: { original: r } }) => <span className="line-clamp-2 max-w-[320px] text-xs text-destructive">{r.lastError ?? ""}</span> },
    { id: "category", header: "Kategori", enableSorting: true, cell: ({ row: { original: r } }) => <span className="block max-w-[180px] truncate">{r.categoryName ?? "—"}</span> },
    { id: "brand", header: "Marka", enableSorting: true, cell: ({ row: { original: r } }) => r.brandName ?? "—" },
    { id: "published", header: "Son gönderim", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-xs">{fmtDateTime(r.publishedAt)}</span> },
    { id: "updated", header: "Güncellenme", enableSorting: true, cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-xs">{fmtDateTime(r.updatedAt)}</span> },
    {
      id: "actions", header: "", enableSorting: false, enableHiding: false, meta: { label: "İşlemler" },
      cell: ({ row: { original: r } }) => {
        const edit = wooEditUrl(r.storeUrl, r.wooProductId);
        return (
          <div className="flex items-center justify-end gap-1">
            {edit && r.status !== "removed" && <a href={edit} target="_blank" rel="noopener noreferrer" title="Sitede düzenle" className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ExternalLink className="size-4" /></a>}
            <Button variant="ghost" size="sm" title={r.status === "removed" ? "Yeniden yayınla" : "Sitede güncelle"} onClick={() => act(r, "update")} disabled={busyId === r.id}>
              {busyId === r.id ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            </Button>
            {r.status !== "removed" && <Button variant="ghost" size="sm" title="Siteden kaldır" className="text-destructive hover:text-destructive" onClick={() => act(r, "remove")} disabled={busyId === r.id}><Trash2 className="size-4" /></Button>}
          </div>
        );
      },
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [busyId]);

  const d = f.draft;
  const filtersSlot = (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Durum"><Sel value={d.status} onChange={(v) => f.set("status", v)} options={Object.entries(PUB_STATUS).map(([value, s]) => ({ value, label: s.label }))} /></Field>
        <Field label="Site"><Sel value={d.channelId} onChange={(v) => f.set("channelId", v)} options={facets.sites.map((s) => ({ value: s.id, label: s.name }))} all="Tüm siteler" /></Field>
        <Field label="Platform"><Sel value={d.platform} onChange={(v) => f.set("platform", v)} options={[{ value: "amazon", label: "Amazon" }, { value: "etsy", label: "Etsy" }, { value: "ebay", label: "eBay" }]} /></Field>
        <Field label="Pazar / ülke"><Sel value={d.marketplace} onChange={(v) => f.set("marketplace", v)} options={facets.marketplaces.map((m) => ({ value: m.value, label: m.value }))} /></Field>
      </div>
      <Field label="Kategori" hint="Alt kategoriler dahil."><CategorySelect facets={facets} value={d.categoryId} onChange={(v) => f.set("categoryId", v)} /></Field>
      <Field label="Marka"><BrandSelect facets={facets} value={d.brandId} onChange={(v) => f.set("brandId", v)} /></Field>
      <div className="flex flex-col gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={d.hasError} onChange={(e) => f.set("hasError", e.target.checked)} /> Hata / uyarı mesajı olanlar</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={d.offerSeparate} onChange={(e) => f.set("offerSeparate", e.target.checked)} /> Ayrı sayfası olan teklifler</label>
      </div>
      <Field label="Tarih aralığı">
        <select value={d.dateField} onChange={(e) => f.set("dateField", e.target.value)} className="mb-1.5 h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs">
          <option value="updated">Güncellenme</option><option value="published">Son gönderim</option>
        </select>
        <DateRange from={d.dateFrom} to={d.dateTo} onFrom={(v) => f.set("dateFrom", v)} onTo={(v) => f.set("dateTo", v)} />
      </Field>
    </div>
  );

  return (
    <>
      {batch.banner}
      <SelectionBar count={selIds.length} onClear={() => { setSelIds([]); f.reload(); }}>
        <Button size="sm" variant="outline" disabled={batch.busy} onClick={() => bulk("update")}><RefreshCw className="size-4" /> Sitede güncelle ({selIds.length})</Button>
        <Button size="sm" variant="outline" className="text-destructive" disabled={batch.busy} onClick={() => bulk("remove")}><Trash2 className="size-4" /> Siteden kaldır ({selIds.length})</Button>
      </SelectionBar>
      <DataGrid<AffiliatePublicationGridRow>
        columns={columns}
        fetcher={(q: DataGridQuery) => fetchAffiliatePublicationsPage(q, eff)}
        getRowId={(r) => r.id}
        enableSelection
        onSelectionChange={setSelIds}
        onSelectAllMatching={(search) => fetchAffiliatePublicationIds(eff, search)}
        reloadKey={f.reloadKey}
        defaultSort={[{ id: "updated", desc: true }]}
        defaultColumnVisibility={{ asin: false, platform: false, error: false, category: false, brand: false, updated: false }}
        searchPlaceholder="Ürün, ASIN / ilan no ya da site ara…"
        filtersSlot={filtersSlot}
        onApplyFilters={() => f.apply()}
        onClearFilters={f.clear}
        activeFilterCount={f.activeCount}
        toolbarLeft={<Button size="sm" onClick={() => setOpen(true)} disabled={!sites.length} title={sites.length ? undefined : "Önce Siteler'den bir WooCommerce sitesi bağlayın"}><Send className="size-4" /> Ürünleri yayınla</Button>}
      />
      {open && <PublishDialog sites={sites} facets={facets} onClose={() => setOpen(false)} onDone={async () => f.reload()} />}
    </>
  );
}

/**
 * Site seç + ürün seç (Ürünler grid'inin süzgeçleriyle) → sırayla gönder (her ürün ayrı istek; ilerleme ve sonuç satır satır).
 * presetProductIds verilirse (Ürünler'de toplu seçim) seçici gösterilmez.
 */
export function PublishDialog({ sites, facets, onClose, onDone, presetProductIds }: {
  sites: SiteOpt[]; facets: AffiliateListFacets | null; onClose: () => void; onDone: () => Promise<void>; presetProductIds?: string[];
}) {
  const [siteId, setSiteId] = React.useState(sites[0]?.id ?? "");
  const [onlyNew, setOnlyNew] = React.useState(!presetProductIds);
  const [picked, setPicked] = React.useState<string[]>(presetProductIds ?? []);
  const [running, setRunning] = React.useState(false);
  const [results, setResults] = React.useState<{ id: string; ok: boolean; msg: string }[]>([]);
  const stop = React.useRef(false);
  const base = React.useMemo(() => ({
    role: "main" as const, hasTitle: true,
    ...(onlyNew && siteId ? { publication: "none" as const, channelId: siteId } : {}),
  }), [onlyNew, siteId]);

  const start = async () => {
    if (!siteId || !picked.length) return;
    setRunning(true); stop.current = false; setResults([]);
    let ok = 0;
    for (const id of picked) {
      if (stop.current) break;
      try {
        const r = await publishAffiliateToSite(id, siteId);
        const res = r.ok ? r.data : undefined;
        if (res?.ok) { ok++; setResults((x) => [...x, { id, ok: true, msg: res.created ? "Oluşturuldu" : "Güncellendi" }]); }
        else setResults((x) => [...x, { id, ok: false, msg: (r.ok ? res?.error : r.error) ?? "Hata" }]);
      } catch { setResults((x) => [...x, { id, ok: false, msg: "Bağlantı hatası" }]); }
    }
    setRunning(false);
    toast.success(`${ok}/${picked.length} ürün siteye gönderildi.`);
    await onDone();
  };
  const failed = results.filter((r) => !r.ok);

  return (
    <Modal open onClose={running ? () => {} : onClose} title="Ürünleri siteye yayınla" className="max-w-6xl">
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] space-y-1.5">
            <Label>Site</Label>
            <select value={siteId} onChange={(e) => setSiteId(e.target.value)} disabled={running} className={selectCls}>
              {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          {!presetProductIds && (
            <label className="flex h-9 items-center gap-2 text-sm"><input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} disabled={running} /> Yalnız bu sitede olmayanlar</label>
          )}
          <span className="ml-auto text-xs text-muted-foreground">{picked.length} ürün seçili · teklifler ve bilgisi toplanmamış ürünler listelenmez</span>
        </div>
        {!presetProductIds && !running && !results.length && (
          <AffiliateProductPicker facets={facets} selected={picked} onChange={setPicked} base={base} storeKey="affiliate:picker:publish" hide={["role", "publication", "channelId"]} />
        )}
        {(running || results.length > 0) && (
          <div className="rounded-md border p-3 text-sm">
            <p className="flex items-center gap-2">{running && <Loader2 className="size-4 animate-spin" />} {results.length}/{picked.length} gönderildi · {results.length - failed.length} başarılı{failed.length ? `, ${failed.length} hata` : ""}</p>
            {failed.length > 0 && (
              <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-xs">
                {failed.map((r) => <li key={r.id} className="flex items-start gap-1.5 text-destructive"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> <Link href={`/affiliate/products/${r.id}`} className="underline">Ürün</Link>: {r.msg}</li>)}
              </ul>
            )}
            {!running && !failed.length && <p className="mt-1 flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-4" /> Tümü gönderildi.</p>}
          </div>
        )}
        <div className="flex justify-end gap-2">
          {running
            ? <Button variant="outline" onClick={() => { stop.current = true; }}>Durdur</Button>
            : <Button variant="outline" onClick={onClose}>Kapat</Button>}
          {!results.length && (
            <Button onClick={start} disabled={running || !siteId || !picked.length}>
              {running ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {picked.length} ürünü gönder
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
