"use client";
// SEO > Sıralama Takibi: site + dönem seçimi, kova süzgeçleri (İlk 3 … Görünmüyor, Yükselenler/Düşenler, Blog adayları),
// sunucu taraflı sayfalı ürün tablosu; satıra tıklayınca ürünün aramaları.
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Loader2, RefreshCw } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/Modal";
import { SerpLookupModal } from "@/components/seo/SerpLookupModal";
import { buildBlogBrief } from "@/lib/searchConsole/blogBrief";
import { pickProductKeyword } from "@/lib/serp/core";
import { BUCKETS, type ProductRank, type RankBucket, type RankFilter } from "@/lib/searchConsole/rank";
import type { GscQueryRow } from "@velocity/db";
import { productQueriesAction, rankingIdsAction, rankingsAction, rankSitesAction, refreshProductPagesAction, weeklyBlogCountAction, type RankPage, type RankSite } from "./actions";

const nf = new Intl.NumberFormat("tr-TR");
const fmtDay = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" }) : "—");
const BUCKET_TONE: Record<RankBucket, string> = {
  top3: "bg-emerald-600/10 text-emerald-700", top10: "bg-emerald-600/10 text-emerald-700", top20: "bg-sky-600/10 text-sky-700",
  top50: "bg-amber-500/10 text-amber-700", deep: "bg-orange-500/10 text-orange-700", none: "bg-muted text-muted-foreground",
};
const bucketLabel = (b: RankBucket) => BUCKETS.find((x) => x.key === b)?.label ?? b;

export function RankingsClient() {
  const [sites, setSites] = React.useState<RankSite[] | null>(null);
  const [channelId, setChannelId] = React.useState("");
  const [days, setDays] = React.useState(28);
  const [filter, setFilter] = React.useState<RankFilter>("all");
  const [meta, setMeta] = React.useState<Omit<RankPage, "rows" | "total"> | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [detail, setDetail] = React.useState<ProductRank | null>(null);
  const [serpQuery, setSerpQuery] = React.useState<string | null>(null);
  const [weekPosts, setWeekPosts] = React.useState<number | null>(null);
  const router = useRouter();

  const loadSites = React.useCallback(async () => {
    try {
      const r = await rankSitesAction();
      if (!r.ok) { toast.error(r.error); return; }
      setSites(r.data);
      setChannelId((c) => c || r.data[0]?.channelId || "");
    } catch { toast.error("Siteler yüklenemedi; sayfayı yenileyin."); }
  }, []);
  React.useEffect(() => { void loadSites(); }, [loadSites]);
  // Bu hafta sitede açılan yazı sayısı (taslak dahil): haftalık blog sınırı önerisi için.
  React.useEffect(() => {
    if (!channelId) return;
    let live = true;
    setWeekPosts(null);
    weeklyBlogCountAction(channelId).then((r) => { if (live && r.ok) setWeekPosts(r.data); }).catch(() => undefined);
    return () => { live = false; };
  }, [channelId]);

  const writeBlog = React.useCallback(async (r: ProductRank) => {
    const site = sites?.find((s) => s.channelId === channelId);
    if (!site) return;
    try {
      const q = await productQueriesAction(channelId, r.path, days);
      const brief = buildBlogBrief({
        name: r.name || r.path, path: r.path, storeUrl: site.storeUrl, siteName: site.name,
        queries: q.ok ? q.data.map((x) => ({ query: x.query, impressions: x.impressions, position: x.position })) : [],
      });
      sessionStorage.setItem("blog-compose:prefill", JSON.stringify({ channelId, ...brief }));
      router.push(`/channels/${channelId}/blog/compose`);
    } catch { toast.error("Ürünün aramaları okunamadı; tekrar deneyin."); }
  }, [sites, channelId, days, router]);

  const sendToSeoEditor = React.useCallback(async (ids: string[]) => {
    const mscIds = [...new Set(ids.filter((id) => id.startsWith("m:")).map((id) => id.slice(2)))];
    const skipped = ids.length - mscIds.length;
    if (!mscIds.length) { toast.error("Seçilen ürünlerin PivoXML'de kartı yok; Toplu SEO Editörü yalnız PivoXML kartlarıyla çalışır."); return; }
    const site = sites?.find((s) => s.channelId === channelId);
    const name = `${site?.name ?? "Site"} · Google sıralaması zayıf ürünler · ${new Date().toLocaleDateString("tr-TR")}`;
    sessionStorage.setItem("seo-editor:prefill", JSON.stringify({ ids: mscIds, name }));
    if (skipped > 0) toast.message(`${nf.format(skipped)} ürünün PivoXML kartı olmadığı için atlandı.`);
    router.push("/marketing/seo-editor");
  }, [sites, channelId, router]);

  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    if (!channelId) return { rows: [] as ProductRank[], total: 0 };
    try {
      const r = await rankingsAction(channelId, days, { filter, search: q.globalFilter, sort: q.sorting, pageIndex: q.pageIndex, pageSize: q.pageSize });
      if (!r.ok) { toast.error(r.error); return { rows: [], total: 0 }; }
      const { rows, total, ...m } = r.data;
      setMeta(m);
      return { rows, total };
    } catch { toast.error("Sıralama verisi yüklenemedi."); return { rows: [], total: 0 }; }
  }, [channelId, days, filter]);

  const columns = React.useMemo<ColumnDef<ProductRank, unknown>[]>(() => [
    {
      accessorKey: "name", header: "Ürün", enableSorting: true,
      cell: ({ row: { original: r } }) => (
        <div className="min-w-56">
          {r.mscId ? <Link href={`/msc/${r.mscId}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>{r.name || r.path}</Link> : <span className="font-medium">{r.name || r.path}</span>}
          <div className="text-xs text-muted-foreground">{r.sku ? `${r.sku} · ` : ""}{r.mscId ? "" : "PivoXML kartı yok · "}{r.path}</div>
        </div>
      ),
    },
    {
      accessorKey: "position", header: "Ort. sıra", enableSorting: true,
      cell: ({ row: { original: r } }) => (
        <div className="whitespace-nowrap">
          <span className="tabular-nums font-medium">{r.position?.toLocaleString("tr-TR") ?? "—"}</span>
          <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] ${BUCKET_TONE[r.bucket]}`}>{bucketLabel(r.bucket)}</span>
        </div>
      ),
    },
    {
      accessorKey: "change", header: "Değişim", enableSorting: true,
      cell: ({ row: { original: r } }) => r.change == null ? <span className="text-xs text-muted-foreground">{r.position != null && r.prevPosition == null ? "yeni" : "—"}</span>
        : Math.abs(r.change) < 0.5 ? <span className="text-xs text-muted-foreground">aynı</span>
        : <span className={`inline-flex items-center gap-0.5 tabular-nums ${r.change > 0 ? "text-emerald-600" : "text-destructive"}`}>{r.change > 0 ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}{Math.abs(r.change).toLocaleString("tr-TR")}</span>,
    },
    { accessorKey: "impressions", header: "Gösterim", enableSorting: true, cell: ({ getValue }) => <span className="tabular-nums">{nf.format(Number(getValue()))}</span> },
    { accessorKey: "clicks", header: "Tıklama", enableSorting: true, cell: ({ getValue }) => <span className="tabular-nums">{nf.format(Number(getValue()))}</span> },
    { accessorKey: "queries", header: "Arama sayısı", enableSorting: true, cell: ({ getValue }) => <span className="tabular-nums">{nf.format(Number(getValue()))}</span> },
    {
      accessorKey: "topQuery", header: "En çok gösterildiği arama", enableSorting: false,
      cell: ({ row: { original: r } }) => r.topQuery ? <span>{r.topQuery} <span className="text-xs text-muted-foreground">({r.topQueryPos?.toLocaleString("tr-TR")}. sıra)</span></span> : <span className="text-muted-foreground">—</span>,
    },
  ], []);

  if (!sites) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p>;
  if (!sites.length) return (
    <p className="text-sm text-muted-foreground">Henüz Search Console&apos;a eşlenmiş site yok. <Link href="/seo/search-console" className="underline">SEO &gt; Search Console</Link> sayfasından bağlanıp sitelerinizi eşleyin.</p>
  );
  const site = sites.find((s) => s.channelId === channelId);
  const chip = (key: RankFilter, label: string, count?: number, hint?: string) => (
    <button key={key} type="button" title={hint} onClick={() => setFilter(key)}
      className={`rounded-full border px-3 py-1 text-xs ${filter === key ? "border-[var(--link)] bg-[color-mix(in_srgb,var(--link)_10%,transparent)] font-medium" : "text-muted-foreground hover:text-foreground"}`}>
      {label}{count != null && <span className="ml-1 tabular-nums">{nf.format(count)}</span>}
    </button>
  );
  const c = meta?.counts;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Site" className="h-9 rounded-md border bg-background px-2 text-sm" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
          {sites.map((s) => <option key={s.channelId} value={s.channelId}>{s.name}</option>)}
        </select>
        <select aria-label="Dönem" className="h-9 rounded-md border bg-background px-2 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Son 7 gün</option><option value={28}>Son 28 gün</option><option value={90}>Son 90 gün</option>
        </select>
        <span className="text-xs text-muted-foreground">
          {meta?.from ? `${fmtDay(meta.from)} – ${fmtDay(meta.to)}, önceki eş dönemle kıyas` : site?.syncedThrough ? "" : "Bu site henüz eşitlenmedi."}
          {site && ` · sitede ${nf.format(site.pagesCount)} ürün adresi`}
        </span>
        <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={busy || !channelId} title="Ürün adresleri her gün kendiliğinden yenilenir; yeni yayınlananlar için elle de yenileyebilirsiniz."
          onClick={async () => {
            setBusy(true);
            try {
              const r = await refreshProductPagesAction(channelId);
              if (r.ok) { toast.success(`${nf.format(r.data.written)} ürün adresi okundu.`); await loadSites(); setReloadKey((k) => k + 1); } else toast.error(r.error);
            } catch { toast.error("Ürün adresleri okunamadı."); } finally { setBusy(false); }
          }}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Ürün adreslerini yenile
        </Button>
      </div>
      {site && site.syncedThrough && site.pagesCount === 0 && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">Sitedeki ürün adresleri henüz okunmadı. &quot;Ürün adreslerini yenile&quot;ye basın (yalnız okunur, sitede bir şey değişmez).</p>
      )}
      <div className="flex flex-wrap gap-2">
        {chip("all", "Tümü", meta?.products)}
        {BUCKETS.map((b) => chip(b.key, b.label, c?.[b.key], b.hint))}
        <span className="mx-1 w-px bg-border" aria-hidden />
        {chip("up", "Yükselenler", undefined, "Önceki döneme göre en az 1 sıra yükselen")}
        {chip("down", "Düşenler", undefined, "Önceki döneme göre en az 1 sıra düşen")}
        {chip("weak", "Blog adayları", c ? c.none + c.top50 + c.deep : undefined, "Görünmeyen ya da 20'nin gerisindeki ürünler")}
      </div>
      <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
        <b className="text-foreground">Ne yapmalı?</b> Zayıf ürünleri seçip <b>Toplu SEO Editörü&apos;ne gönder</b>in: ürün adı, açıklaması ve meta
        bilgileri bu ürünün Google&apos;da gerçekten arandığı kelimelerle yeniden yazılır (önce önizleme, onayınız olmadan siteye gitmez).
        Hiç görünmeyen ürünler için satır menüsündeki <b>Blog yazısı yaz</b> konu ve anahtar kelimeleri hazır doldurur.
        {weekPosts != null && (
          <span className={weekPosts >= 10 ? " text-amber-700" : ""}> Bu sitede son 7 günde {nf.format(weekPosts)} yazı açıldı; site başına haftada 5–10 yazı önerilir{weekPosts >= 10 ? " — bu hafta sınıra ulaştınız, kaliteyi düşürmemek için yavaşlayın" : ""}.</span>
        )}
      </div>
      <DataGrid<ProductRank>
        key={`${channelId}:${days}:${filter}`}
        columns={columns}
        fetcher={fetcher}
        getRowId={(r) => (r.mscId ? `m:${r.mscId}` : `w:${r.wooId}`)}
        enableSelection
        bulkActions={[{ label: "Toplu SEO Editörü'ne gönder", run: sendToSeoEditor }]}
        onSelectAllMatching={(search) => rankingIdsAction(channelId, days, filter, search)}
        rowActions={(r) => [
          { label: "Blog yazısı yaz", onClick: () => writeBlog(r) },
          { label: "Aramalarını gör", onClick: () => setDetail(r) },
          { label: "Google'da kimler var?", onClick: () => setSerpQuery(pickProductKeyword({ name: r.name, searchQueries: r.topQuery ? [{ q: r.topQuery, i: 1 }] : [] }) ?? r.name) },
        ]}
        reloadKey={reloadKey}
        searchPlaceholder="Ürün adı, stok kodu ya da arama…"
        defaultSort={[{ id: "impressions", desc: true }]}
        onRowClick={(r: ProductRank) => setDetail(r)}
      />
      <QueriesModal channelId={channelId} days={days} product={detail} onClose={() => setDetail(null)} />
      <SerpLookupModal query={serpQuery} onClose={() => setSerpQuery(null)} />
    </div>
  );
}

function QueriesModal({ channelId, days, product, onClose }: { channelId: string; days: number; product: ProductRank | null; onClose: () => void }) {
  const [rows, setRows] = React.useState<GscQueryRow[] | null>(null);
  React.useEffect(() => {
    if (!product) return;
    let live = true;
    setRows(null);
    productQueriesAction(channelId, product.path, days).then((r) => { if (!live) return; if (r.ok) setRows(r.data); else { toast.error(r.error); setRows([]); } })
      .catch(() => { if (live) { toast.error("Aramalar yüklenemedi."); setRows([]); } });
    return () => { live = false; };
  }, [channelId, days, product]);
  return (
    <Modal open={!!product} onClose={onClose} title={product?.name ?? ""} className="max-w-3xl">
      {product && (
        <div className="space-y-3 text-sm">
          <p className="text-xs text-muted-foreground">{product.path} · ortalama sıra {product.position?.toLocaleString("tr-TR") ?? "—"} · {nf.format(product.impressions)} gösterim · {nf.format(product.clicks)} tıklama</p>
          {product.bucket === "none" && <p className="rounded-lg border p-3 text-muted-foreground">Bu ürün seçilen dönemde Google aramalarında hiç gösterilmedi. Ürünü anlatan, aranan kelimeleri içeren bir blog yazısı ve ürün açıklamasının güçlendirilmesi ilk adımdır.</p>}
          {rows == null ? <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Yükleniyor…</p> : rows.length > 0 && (
            <div className="max-h-[60vh] overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-background text-xs text-muted-foreground"><tr><th className="p-2 text-left">Arama</th><th className="p-2 text-right">Sıra</th><th className="p-2 text-right">Gösterim</th><th className="p-2 text-right">Tıklama</th></tr></thead>
                <tbody>{rows.map((q) => (
                  <tr key={q.query} className="border-t"><td className="p-2">{q.query}</td><td className="p-2 text-right tabular-nums">{q.position?.toLocaleString("tr-TR") ?? "—"}</td><td className="p-2 text-right tabular-nums">{nf.format(q.impressions)}</td><td className="p-2 text-right tabular-nums">{nf.format(q.clicks)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
