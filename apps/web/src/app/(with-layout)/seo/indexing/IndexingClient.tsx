"use client";
// SEO > Dizin Durumu: site seçimi, durum süzgeçleri, günlük kota, ürün tablosu (Google'ın gerekçesi + ne yapılmalı).
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { INDEX_STATUSES, type IndexFilter, type IndexRow, type IndexStatus } from "@/lib/searchConsole/inspect";
import { indexIdsAction, indexRowsAction, indexSitesAction, inspectNowAction, refreshIndexPagesAction, setInspectCapAction, type IndexPage, type IndexSite } from "./actions";

const nf = new Intl.NumberFormat("tr-TR");
const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" }) : "—");
const TONE: Record<IndexStatus, string> = {
  seen: "bg-emerald-600/10 text-emerald-700", indexed: "bg-sky-600/10 text-sky-700", not_indexed: "bg-orange-500/10 text-orange-700",
  unknown: "bg-destructive/10 text-destructive", excluded: "bg-amber-500/10 text-amber-700", error: "bg-muted text-muted-foreground", pending: "bg-muted text-muted-foreground",
};
const label = (s: IndexStatus) => INDEX_STATUSES.find((x) => x.key === s)?.label ?? s;

export function IndexingClient() {
  const router = useRouter();
  const [sites, setSites] = React.useState<IndexSite[] | null>(null);
  const [channelId, setChannelId] = React.useState("");
  const [filter, setFilter] = React.useState<IndexFilter>("problem");
  const [meta, setMeta] = React.useState<Omit<IndexPage, "rows" | "total"> | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [busy, setBusy] = React.useState("");
  const [cap, setCap] = React.useState("");

  const loadSites = React.useCallback(async () => {
    try {
      const r = await indexSitesAction();
      if (!r.ok) { toast.error(r.error); return; }
      setSites(r.data);
      setChannelId((c) => c || r.data[0]?.channelId || "");
    } catch { toast.error("Siteler yüklenemedi; sayfayı yenileyin."); }
  }, []);
  React.useEffect(() => { void loadSites(); }, [loadSites]);
  const site = sites?.find((s) => s.channelId === channelId);
  React.useEffect(() => { if (site) setCap(String(site.inspectCap)); }, [site?.channelId, site?.inspectCap]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    if (!channelId) return { rows: [] as IndexRow[], total: 0 };
    try {
      const r = await indexRowsAction(channelId, { filter, search: q.globalFilter, sort: q.sorting, pageIndex: q.pageIndex, pageSize: q.pageSize });
      if (!r.ok) { toast.error(r.error); return { rows: [], total: 0 }; }
      const { rows, total, ...m } = r.data;
      setMeta(m);
      return { rows, total };
    } catch { toast.error("Dizin verisi yüklenemedi."); return { rows: [], total: 0 }; }
  }, [channelId, filter]);

  const inspect = React.useCallback(async (ids: string[]) => {
    setBusy("inspect");
    try {
      const r = await inspectNowAction(channelId, ids);
      if (!r.ok) { toast.error(r.error); return; }
      if (r.data.stopped) toast.warning(`${nf.format(r.data.inspected)} ürün denetlendi, sonra durdu: ${r.data.stopped}`);
      else toast.success(`${nf.format(r.data.inspected)} ürün denetlendi.`);
      if (ids.length > 50) toast.message("Tek seferde en çok 50 ürün denetlenir; kalanlar sırayla otomatik denetlenecek.");
      await loadSites(); setReloadKey((k) => k + 1);
    } catch { toast.error("Denetim yapılamadı."); } finally { setBusy(""); }
  }, [channelId, loadSites]);

  const sendToSeoEditor = React.useCallback(async (ids: string[]) => {
    const mscIds = [...new Set(ids.filter((id) => id.startsWith("m:")).map((id) => id.slice(2)))];
    if (!mscIds.length) { toast.error("Seçilen ürünlerin PivoXML'de kartı yok; Toplu SEO Editörü yalnız PivoXML kartlarıyla çalışır."); return; }
    const skipped = ids.length - mscIds.length;
    sessionStorage.setItem("seo-editor:prefill", JSON.stringify({ ids: mscIds, name: `${site?.name ?? "Site"} · Google dizininde olmayan ürünler · ${new Date().toLocaleDateString("tr-TR")}` }));
    if (skipped > 0) toast.message(`${nf.format(skipped)} ürünün PivoXML kartı olmadığı için atlandı.`);
    router.push("/marketing/seo-editor");
  }, [site?.name, router]);

  const columns = React.useMemo<ColumnDef<IndexRow, unknown>[]>(() => [
    {
      accessorKey: "name", header: "Ürün", enableSorting: true,
      cell: ({ row: { original: r } }) => (
        <div className="min-w-56">
          {r.mscId ? <Link href={`/msc/${r.mscId}`} className="font-medium hover:underline">{r.name || r.path}</Link> : <span className="font-medium">{r.name || r.path}</span>}
          <div className="text-xs text-muted-foreground">{r.sku ? `${r.sku} · ` : ""}{r.path}</div>
        </div>
      ),
    },
    {
      accessorKey: "status", header: "Durum", enableSorting: true,
      cell: ({ row: { original: r } }) => <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] ${TONE[r.status]}`}>{label(r.status)}</span>,
    },
    {
      accessorKey: "reason", header: "Google'ın gerekçesi / ne yapmalı", enableSorting: false,
      cell: ({ row: { original: r } }) => (
        <div className="min-w-72 max-w-xl text-sm">
          <div>{r.reason}</div>
          {r.advice && <div className="text-xs text-muted-foreground">{r.advice}</div>}
          {r.inSitemap === false && r.status !== "seen" && r.status !== "indexed" && <div className="text-xs text-amber-700">Google bu adresi site haritasında görmedi.</div>}
        </div>
      ),
    },
    { accessorKey: "impressions", header: "Gösterim (28 gün)", enableSorting: true, cell: ({ getValue }) => <span className="tabular-nums">{nf.format(Number(getValue()))}</span> },
    { accessorKey: "lastCrawl", header: "Google son tarama", enableSorting: true, cell: ({ getValue }) => <span className="whitespace-nowrap text-xs">{fmtDate(getValue() as string | null)}</span> },
    { accessorKey: "inspectedAt", header: "Denetlendi", enableSorting: true, cell: ({ getValue }) => <span className="whitespace-nowrap text-xs">{fmtDate(getValue() as string | null)}</span> },
  ], []);

  if (!sites) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p>;
  if (!sites.length) return (
    <p className="text-sm text-muted-foreground">Henüz Search Console&apos;a eşlenmiş site yok. <Link href="/seo/search-console" className="underline">SEO &gt; Search Console</Link> sayfasından bağlanıp sitelerinizi eşleyin.</p>
  );
  const c = meta?.counts;
  const problems = c ? c.not_indexed + c.unknown + c.excluded : undefined;
  const capN = site?.inspectCap ?? 0;
  const daysLeft = meta && capN > 0 ? Math.ceil(meta.queued / capN) : null;
  const chip = (key: IndexFilter, text: string, count?: number, hint?: string) => (
    <button key={key} type="button" title={hint} onClick={() => setFilter(key)}
      className={`rounded-full border px-3 py-1 text-xs ${filter === key ? "border-[var(--link)] bg-[color-mix(in_srgb,var(--link)_10%,transparent)] font-medium" : "text-muted-foreground hover:text-foreground"}`}>
      {text}{count != null && <span className="ml-1 tabular-nums">{nf.format(count)}</span>}
    </button>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Site" className="h-9 rounded-md border bg-background px-2 text-sm" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          {sites.map((s) => <option key={s.channelId} value={s.channelId}>{s.name}</option>)}
        </select>
        {site && <span className="text-xs text-muted-foreground">sitede {nf.format(site.pagesCount)} ürün adresi</span>}
        <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={!!busy || !channelId} title="Ürün adresleri her gün kendiliğinden yenilenir."
          onClick={async () => {
            setBusy("pages");
            try {
              const r = await refreshIndexPagesAction(channelId);
              if (r.ok) { toast.success(`${nf.format(r.data.written)} ürün adresi okundu.`); await loadSites(); setReloadKey((k) => k + 1); } else toast.error(r.error);
            } catch { toast.error("Ürün adresleri okunamadı."); } finally { setBusy(""); }
          }}>
          {busy === "pages" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Ürün adreslerini yenile
        </Button>
      </div>

      {site && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
          <span>Bugün <b className="tabular-nums">{nf.format(site.inspectToday)}</b> / {nf.format(capN)} ürün denetlendi.</span>
          {meta && <span className="text-muted-foreground">Sırada {nf.format(meta.queued)} ürün{daysLeft != null && meta.queued > 0 ? ` (yaklaşık ${nf.format(daysLeft)} günde biter)` : ""}.</span>}
          <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            Günlük denetim sınırı
            <input type="number" min={0} max={1800} step={100} className="h-8 w-24 rounded-md border bg-background px-2 text-sm text-foreground" value={cap} onChange={(e) => setCap(e.target.value)} />
            <Button type="button" size="sm" variant="outline" disabled={!!busy || cap === String(capN)}
              onClick={async () => {
                setBusy("cap");
                try { const r = await setInspectCapAction(channelId, Number(cap)); if (r.ok) { toast.success(`Günlük sınır ${nf.format(r.data)} oldu.`); await loadSites(); } else toast.error(r.error); }
                catch { toast.error("Kaydedilemedi."); } finally { setBusy(""); }
              }}>Kaydet</Button>
          </label>
          <p className="w-full text-xs text-muted-foreground">Google site başına günde en çok 2.000 denetime izin verir; Search Console&apos;da elle denetim için pay bırakmak amacıyla sınır en çok 1.800. Dizinde olmayanlar 7 günde, dizindekiler 30 günde bir yeniden denetlenir.</p>
          {site.inspectError && <p className="w-full text-xs text-destructive">Son denetim durdu: {site.inspectError} (2 saat sonra yeniden denenir)</p>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {chip("problem", "Sorunlu", problems, "Dizinde değil + Google bilmiyor + Hariç tutuldu")}
        {chip("all", "Tümü", meta?.products)}
        <span className="mx-1 w-px bg-border" aria-hidden />
        {INDEX_STATUSES.map((s) => chip(s.key, s.label, c?.[s.key], s.hint))}
      </div>

      <DataGrid<IndexRow>
        key={`${channelId}:${filter}`}
        columns={columns}
        fetcher={fetcher}
        getRowId={(r) => (r.mscId ? `m:${r.mscId}` : `w:${r.wooId}`)}
        reloadKey={reloadKey}
        enableSelection
        bulkActions={[
          { label: "Toplu SEO Editörü'ne gönder", run: sendToSeoEditor },
          { label: "Şimdi denetle (en çok 50)", run: inspect },
        ]}
        onSelectAllMatching={(search) => indexIdsAction(channelId, filter, search)}
        rowActions={(r) => [
          { label: "Şimdi denetle", onClick: () => inspect([r.mscId ? `m:${r.mscId}` : `w:${r.wooId}`]) },
          ...(r.url ? [{ label: "Sitede aç", onClick: () => { window.open(r.url!, "_blank", "noopener"); } }] : []),
        ]}
        searchPlaceholder="Ürün adı, stok kodu ya da adres…"
        defaultSort={[{ id: "status", desc: false }]}
      />
    </div>
  );
}
