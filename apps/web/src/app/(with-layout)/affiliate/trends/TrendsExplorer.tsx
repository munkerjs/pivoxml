"use client";
// Trend Ürün Keşfi: (1) kelime araması (Amazon arama sonuç sayfası, isteğe bağlı kategori düğümü + Amazon sıralaması, 1–3 sayfa) ya da
// (2) kategori listeleri (Çok Satanlar / Yükselenler / Yeni Çıkanlar). Sonuçlar sunucuda süzülür (lib/affiliate/trends.ts saf
// süzgeçleri; "Filtreler" paneli), istemcide sıralanır/sayfalanır (DataGrid). Süzgeç ve sorgu sekme oturumunda hatırlanır; süzgeç
// uygulamak Amazon'a yeni istek ATMAZ (yalnız önbellek). Seçilenler sıralı döngüyle Ürünler'e eklenir (ürün başına ayrı toplama).
import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertTriangle, Bookmark, CheckCircle2, ExternalLink, Loader2, Plus, RefreshCw, Search, Sparkles, Trash2, TrendingUp, X,
} from "lucide-react";
import { DataGrid, type DataGridQuery } from "@/components/Common/DataGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/Modal";
import { confirmDialog } from "@/lib/confirm";
import {
  SEARCH_MAX_PAGES, SEARCH_SORTS, TREND_LISTS, fold, normalizeTrendQuery, queryCategory, sortTrendItems,
  type SavedTrendSearch, type TrendQuery, type TrendList,
} from "@/lib/affiliate/trends";
import type { DiscoverRow, DiscoverView } from "@/lib/affiliate/trendsRun";
import {
  importAffiliateLink, discoverAffiliateTrendsAction, listAffiliateTrendSearchesAction, saveAffiliateTrendSearchAction, deleteAffiliateTrendSearchAction,
} from "../actions";
import { money, Stars } from "../shared";
import { useGridFilters, SelectionBar, selectCls, fmtDateTime } from "../gridKit";
import { CategoryPicker } from "./CategoryPicker";
import { TrendFilterFields, EMPTY_TREND_DRAFT, type TrendDraft } from "./TrendFilterPanel";

type Market = { domain: string; name: string; currency: string; needsScrapeDo: boolean };
type Saved = { id: string; name: string; params: Record<string, unknown> };
const QUERY_KEY = "affiliate:trends:query";
const fmtN = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("tr-TR"));

function matches(r: DiscoverRow, words: string[]): boolean {
  if (!words.length) return true;
  const t = fold(`${r.title ?? ""} ${r.brand ?? ""} ${r.asin} ${r.section ?? ""}`);
  return words.every((w) => t.includes(w));
}
const wordsOf = (s: string) => fold(s).split(/\s+/).filter(Boolean);

export function TrendsExplorer({ markets, defaultMarket, hasScrapeDo, scrapeMode, scrapeSuper, usageCredits, hasTag }: {
  markets: Market[]; defaultMarket: string; hasScrapeDo: boolean; scrapeMode: string; scrapeSuper: boolean; usageCredits: number; hasTag: boolean;
}) {
  const [query, setQuery] = React.useState<TrendQuery>(() => normalizeTrendQuery({ marketplace: defaultMarket }, defaultMarket));
  const [lastRun, setLastRun] = React.useState<TrendQuery | null>(null);
  const [view, setView] = React.useState<DiscoverView | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [kw, setKw] = React.useState<string | null>(null);
  const [gridKey, setGridKey] = React.useState(0);
  const [selIds, setSelIds] = React.useState<string[]>([]);
  const [adding, setAdding] = React.useState<DiscoverRow[] | null>(null);
  const [spent, setSpent] = React.useState(0);
  const [progress, setProgress] = React.useState("");
  const [trigger, setTrigger] = React.useState(0);
  const [saved, setSaved] = React.useState<Saved[]>([]);
  const [savedId, setSavedId] = React.useState("");
  const [saveOpen, setSaveOpen] = React.useState(false);
  const f = useGridFilters<TrendDraft>("affiliate:grid:trends", EMPTY_TREND_DRAFT);
  const appliedRef = React.useRef(f.applied);
  appliedRef.current = f.applied;
  const reqSeq = React.useRef(0);
  /** Sonraki süzgeç tetiklemesinde Amazon'dan çekmeye izin ver (kayıtlı arama açılınca). */
  const allowFetchRef = React.useRef(false);

  const market = markets.find((x) => x.domain === query.marketplace) ?? markets[0];
  const blocked = !!market?.needsScrapeDo && !hasScrapeDo;
  const perCredit = scrapeSuper ? 10 : 1;
  const viaScrape = hasScrapeDo && (scrapeMode === "always" || !!market?.needsScrapeDo);

  const execute = React.useCallback(async (q: TrendQuery, opts: { refresh?: boolean; cacheOnly?: boolean; silent?: boolean } = {}) => {
    const seq = ++reqSeq.current;
    setLoading(true);
    if (!opts.silent) setError(null);
    // Arama sayfaları TEK TEK istenir (her çağrı en çok 1 yeni sayfa çeker; öncekiler önbellekten) → istek süresi sınırına
    // takılmaz, sonuç sayfa sayfa büyür. Yalnız-önbellek çağrısı tüm sayfaları bir kerede okur.
    const steps = q.mode === "search" && !opts.cacheOnly ? q.pages : 1;
    let credits = 0, fetched = 0;
    try {
      for (let p = 1; p <= steps; p++) {
        if (steps > 1) setProgress(`Sayfa ${p}/${steps} getiriliyor…`);
        const r = await discoverAffiliateTrendsAction({
          mode: q.mode, marketplace: q.marketplace, list: q.list, category: queryCategory(q), keyword: q.keyword, sort: q.sort,
          pages: steps > 1 ? p : q.pages, priceToAmazon: q.priceToAmazon, refresh: opts.refresh, cacheOnly: opts.cacheOnly, filters: appliedRef.current,
        });
        if (seq !== reqSeq.current) return;
        if (!r.ok || !r.data) {
          const msg = r.ok ? "Sonuç alınamadı." : r.error;
          if (p === 1) { if (!opts.silent) setError(msg); } else toast.warning(`${p}. sayfa alınamadı: ${msg}`);
          break;
        }
        const v = r.data;
        credits += v.credits; fetched += v.fetchedPages;
        setView({ ...v, credits, fetchedPages: fetched, cached: fetched === 0 });
        setError(null); setGridKey((k) => k + 1); setSelIds([]);
        if (!v.hasMore || v.warnings.length) break; // sayfa alınamadıysa aynı sayfayı tekrar denemeyelim
      }
      if (credits) { setSpent((s) => s + credits); toast.info(`scrape.do: bu istek ~${credits} kredi (${fetched} sayfa).`); }
      if (opts.refresh && fetched === 0) toast.info("Sonuç 15 dakikadan yeni; önbellekteki gösteriliyor.");
    } catch { if (seq === reqSeq.current && !opts.silent) setError("Sonuç alınamadı."); }
    finally { if (seq === reqSeq.current) { setLoading(false); setProgress(""); } }
  }, []);

  // Açılış: oturumdaki son sorguyu geri yükle (yalnız önbellekten; kredi harcamaz) + kayıtlı aramaları getir.
  React.useEffect(() => {
    try {
      const s = sessionStorage.getItem(QUERY_KEY);
      if (s) {
        const q = normalizeTrendQuery(JSON.parse(s), defaultMarket);
        if (markets.some((m) => m.domain === q.marketplace)) { setQuery(q); setLastRun(q); setTrigger((t) => t + 1); }
      }
    } catch { /* yok say */ }
    listAffiliateTrendSearchesAction().then((r) => { if (r.ok) setSaved((r.data ?? []) as Saved[]); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Süzgeç uygulandı/temizlendi ya da sorgu geri yüklendi → aynı sorguyu önbellekten süz (fiyat Amazon'a gidiyorsa çekebilir).
  const blockedFor = (q: TrendQuery) => !!markets.find((m) => m.domain === q.marketplace)?.needsScrapeDo && !hasScrapeDo;

  // Süzgeç uygulandı/temizlendi ya da sorgu geri yüklendi → aynı sorguyu önbellekten süz (fiyat Amazon'a gidiyorsa çekebilir).
  // Henüz sonuç yokken (geri yükleme) önbellekte bulunamaması sessizce geçilir.
  React.useEffect(() => {
    if (!lastRun) return;
    const fetchOk = allowFetchRef.current || (lastRun.mode === "search" && lastRun.priceToAmazon);
    allowFetchRef.current = false;
    void execute(lastRun, { cacheOnly: !fetchOk || blockedFor(lastRun), silent: !view });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.reloadKey, trigger]);

  const start = (q: TrendQuery, opts: { refresh?: boolean } = {}) => {
    if (q.mode === "search" && q.keyword.trim().length < 2) { toast.error("Aranacak kelimeyi yazın (en az 2 karakter)."); return; }
    setLastRun(q); setKw(null);
    try { sessionStorage.setItem(QUERY_KEY, JSON.stringify(q)); } catch { /* yok say */ }
    if (blockedFor(q)) { reqSeq.current++; setView(null); setLoading(false); return; } // scrape.do anahtarı yok: istek atılmaz
    void execute(q, opts);
  };
  const patch = (p: Partial<TrendQuery>, autoList = false) => {
    const q = { ...query, ...p };
    setQuery(q);
    // Kategori listelerinde seçim değişince liste hemen gelir (önbellekteyse ücretsiz).
    if (autoList && q.mode === "list") start(q);
  };

  // ── Kayıtlı aramalar ──
  const openSaved = (id: string) => {
    setSavedId(id);
    const s = saved.find((x) => x.id === id);
    if (!s) return;
    const p = s.params as unknown as SavedTrendSearch;
    const q = normalizeTrendQuery(p.query, defaultMarket);
    if (!markets.some((m) => m.domain === q.marketplace)) q.marketplace = defaultMarket;
    const d: TrendDraft = { ...EMPTY_TREND_DRAFT };
    for (const [k, v] of Object.entries(p.filters ?? {})) {
      if (!(k in d)) continue;
      if (typeof d[k] === "boolean") d[k] = v === true; else d[k] = v == null ? "" : String(v);
    }
    setQuery(q); setLastRun(q); setKw(null);
    try { sessionStorage.setItem(QUERY_KEY, JSON.stringify(q)); } catch { /* yok say */ }
    allowFetchRef.current = true;
    f.setDraft(d); f.apply(d);
  };
  const removeSaved = async () => {
    const s = saved.find((x) => x.id === savedId);
    if (!s || !(await confirmDialog({ text: `"${s.name}" kayıtlı araması silinsin mi?`, danger: true, confirmText: "Sil" }))) return;
    const r = await deleteAffiliateTrendSearchAction(s.id);
    if (!r.ok) { toast.error(r.error); return; }
    setSaved((x) => x.filter((y) => y.id !== s.id)); setSavedId("");
  };

  // ── Grid (istemcide sıralama + sayfalama; sunucu süzdü) ──
  const rowsAll = React.useMemo(() => view?.rows ?? [], [view]);
  const kwWords = React.useMemo(() => (kw ? wordsOf(kw) : []), [kw]);
  const fetcher = React.useCallback(async (q: DataGridQuery) => {
    const words = [...kwWords, ...wordsOf(q.globalFilter)];
    const rows = sortTrendItems(rowsAll.filter((r) => matches(r, words)), q.sorting);
    return { rows: rows.slice(q.pageIndex * q.pageSize, (q.pageIndex + 1) * q.pageSize), total: rows.length };
  }, [rowsAll, kwWords]);
  React.useEffect(() => { setGridKey((k) => k + 1); }, [kwWords]);

  const isSearch = view?.mode === "search";
  const listId = lastRun?.list;
  const columns = React.useMemo<ColumnDef<DiscoverRow, unknown>[]>(() => {
    const cols: ColumnDef<DiscoverRow, unknown>[] = [
      { id: "rank", header: "Sıra", enableSorting: true, cell: ({ row: { original: r } }) => <span className="font-semibold tabular-nums">#{r.rank}</span> },
      {
        id: "title", header: "Ürün", enableSorting: true, enableHiding: false,
        cell: ({ row: { original: r } }) => (
          <div className="flex min-w-[260px] max-w-[480px] items-center gap-3">
            {r.image
              // eslint-disable-next-line @next/next/no-img-element -- Amazon görseli (yalnız panelde önizleme)
              ? <img src={r.image} alt="" className="size-12 shrink-0 rounded border bg-white object-contain" loading="lazy" />
              : <div className="size-12 shrink-0 rounded border bg-muted" />}
            <div className="min-w-0">
              <div className="line-clamp-2 text-sm">{r.title ?? <span className="text-muted-foreground">Ad listede yok — eklenince toplanır</span>}</div>
              <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                {r.brand && <span>{r.brand}</span>}
                <span className="font-mono">{r.asin}</span>
                {r.section && <span className="truncate">· {r.section.replace(/ Kategorisinde.*$| - .*$/i, "")}</span>}
              </div>
            </div>
          </div>
        ),
      },
      {
        id: "price", header: "Fiyat", enableSorting: true,
        cell: ({ row: { original: r } }) => r.price == null ? <span className="text-muted-foreground">—</span> : (
          <div className="whitespace-nowrap tabular-nums">
            {money(r.price, r.currency)}
            {r.listPrice != null && <div className="text-[11px] text-muted-foreground line-through">{money(r.listPrice, r.currency)}</div>}
          </div>
        ),
      },
      {
        id: "discount", header: "İndirim", enableSorting: true,
        cell: ({ row: { original: r } }) => r.listPrice != null && r.price != null && r.listPrice > r.price
          ? <span className="tabular-nums text-emerald-700 dark:text-emerald-400">%{Math.round((1 - r.price / r.listPrice) * 100)}</span>
          : <span className="text-muted-foreground">—</span>,
      },
      { id: "rating", header: "Puan", enableSorting: true, cell: ({ row: { original: r } }) => <Stars value={r.rating ?? null} /> },
      { id: "reviews", header: "Yorum", enableSorting: true, cell: ({ row: { original: r } }) => <span className="tabular-nums">{fmtN(r.ratings)}</span> },
    ];
    if (isSearch) {
      cols.push({ id: "bought", header: "Geçen ay", enableSorting: true, cell: ({ row: { original: r } }) => r.bought ? <span className="whitespace-nowrap tabular-nums" title="Amazon: geçen ay en az bu kadar satın alındı">{r.bought.toLocaleString("tr-TR")}+</span> : <span className="text-muted-foreground">—</span> });
    }
    if (!isSearch && listId === "movers-and-shakers") {
      cols.push({ id: "pct", header: "Yükseliş", enableSorting: true, cell: ({ row: { original: r } }) => r.pctChange == null ? "—" : <span className="whitespace-nowrap font-medium text-emerald-700 dark:text-emerald-400">▲ %{r.pctChange.toLocaleString("tr-TR")}</span> });
    }
    cols.push(
      {
        id: "badges", header: "Rozetler", enableSorting: false,
        cell: ({ row: { original: r } }) => (
          <div className="flex max-w-[200px] flex-wrap gap-1">
            {r.bestSeller && <Badge variant="secondary" className="bg-orange-500/15 text-orange-800 dark:text-orange-300">Çok Satan</Badge>}
            {r.amazonsChoice && <Badge variant="secondary" className="bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900">Amazon&apos;un Seçimi</Badge>}
            {r.prime && <Badge variant="outline" className="text-sky-700 dark:text-sky-300">Prime</Badge>}
            {r.sponsored && <Badge variant="outline" className="text-muted-foreground">Sponsorlu</Badge>}
            {r.isNew && <Badge variant="outline" className="gap-1"><Sparkles className="size-3" /> Listeye yeni</Badge>}
          </div>
        ),
      },
      {
        id: "state", header: "Ürünlerimde", enableSorting: false,
        cell: ({ row: { original: r } }) => r.existingId
          ? <Link href={`/affiliate/products/${r.existingId}`}><Badge variant="success" className="gap-1"><CheckCircle2 className="size-3" /> Eklendi</Badge></Link>
          : <span className="text-muted-foreground">—</span>,
      },
      {
        id: "actions", header: "", enableSorting: false, enableHiding: false, meta: { label: "İşlemler" },
        cell: ({ row: { original: r } }) => (
          <a href={`https://www.${view?.marketplace ?? ""}/dp/${r.asin}`} target="_blank" rel="noopener noreferrer nofollow" title="Amazon'da aç"
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ExternalLink className="size-4" /></a>
        ),
      },
    );
    return cols;
  }, [isSearch, listId, view?.marketplace]);

  const rowsById = React.useMemo(() => new Map(rowsAll.map((r) => [r.asin, r])), [rowsAll]);
  const selectAllMatching = React.useCallback(async (search: string) => {
    const words = [...kwWords, ...wordsOf(search)];
    return rowsAll.filter((r) => matches(r, words)).map((r) => r.asin);
  }, [rowsAll, kwWords]);

  const listMeta = TREND_LISTS.find((l) => l.id === query.list)!;
  const pagesHint = query.mode === "search" ? query.pages : 1;
  const creditHint = viaScrape
    ? `Bu ülkede istekler scrape.do ile: sayfa başına ${perCredit} kredi — bu ${query.mode === "search" ? "arama" : "liste"} en çok ${pagesHint * perCredit} kredi. 6 saat içindeki tekrarlar ve süzgeç değişiklikleri önbellekten (ücretsiz).`
    : hasScrapeDo
      ? `Önce ücretsiz doğrudan istek; Amazon engellerse scrape.do (sayfa başına ${perCredit} kredi, en çok ${pagesHint * perCredit}). Süzgeç değişiklikleri önbellekten.`
      : "Doğrudan istek (ücretsiz). Süzgeç değişiklikleri önbellekten.";

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4 py-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label>Keşif yolu</Label>
              <div className="flex rounded-md border p-0.5" role="radiogroup" aria-label="Keşif yolu">
                {([["search", "Kelime ile ara"], ["list", "Kategori listeleri"]] as const).map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={query.mode === id} disabled={loading}
                    onClick={() => patch({ mode: id })}
                    className={`whitespace-nowrap rounded px-3 py-1.5 text-sm transition ${query.mode === id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                    {id === "search" ? <Search className="mr-1 inline size-3.5" /> : <TrendingUp className="mr-1 inline size-3.5" />}{label}
                  </button>
                ))}
              </div>
            </div>
            <div className="w-full space-y-1.5 sm:w-56">
              <Label htmlFor="trend-market">Ülke</Label>
              <select id="trend-market" value={query.marketplace} disabled={loading} className={selectCls}
                onChange={(e) => patch({ marketplace: e.target.value, categoryPath: [] }, true)}>
                {markets.map((x) => <option key={x.domain} value={x.domain}>{x.name} ({x.domain})</option>)}
              </select>
            </div>
            <div className="ml-auto flex flex-wrap items-end gap-2">
              <div className="w-full space-y-1.5 sm:w-56">
                <Label htmlFor="trend-saved">Kayıtlı aramalar</Label>
                <select id="trend-saved" value={savedId} onChange={(e) => openSaved(e.target.value)} className={selectCls} disabled={loading || !saved.length}>
                  <option value="">{saved.length ? "Seçin…" : "Kayıtlı arama yok"}</option>
                  {saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              {savedId && <Button variant="ghost" size="sm" className="text-destructive" title="Kayıtlı aramayı sil" onClick={removeSaved}><Trash2 className="size-4" /></Button>}
              <Button variant="outline" size="sm" onClick={() => setSaveOpen(true)} title="Sorgu + süzgeçleri adıyla kaydet"><Bookmark className="size-4" /> Aramayı kaydet</Button>
            </div>
          </div>

          {query.mode === "search" ? (
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="trend-kw">Arama kelimesi</Label>
                  <div className="flex gap-2">
                    <Input id="trend-kw" value={query.keyword} maxLength={120} placeholder="ör. espresso makinesi, wireless earbuds, yoga mat"
                      onChange={(e) => setQuery({ ...query, keyword: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); start(query); } }} />
                    <Button onClick={() => start(query)} disabled={loading || blocked}>
                      {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Ara
                    </Button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="trend-sort">Amazon sıralaması</Label>
                    <select id="trend-sort" value={query.sort} onChange={(e) => setQuery({ ...query, sort: e.target.value as TrendQuery["sort"] })} className={selectCls}>
                      {SEARCH_SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="trend-pages">Getirilecek sayfa</Label>
                    <select id="trend-pages" value={query.pages} onChange={(e) => setQuery({ ...query, pages: Number(e.target.value) })} className={selectCls}>
                      {Array.from({ length: SEARCH_MAX_PAGES }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} sayfa{n > 1 ? " (daha çok aday)" : ""}</option>)}
                    </select>
                  </div>
                </div>
                <label className="flex items-start gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" className="mt-0.5" checked={query.priceToAmazon} onChange={(e) => setQuery({ ...query, priceToAmazon: e.target.checked })} />
                  <span>Süzgeçlerdeki fiyat aralığını Amazon aramasına da gönder (o aralıkta daha çok aday gelir; fiyat değişince yeni arama sayılır).</span>
                </label>
              </div>
              <div className="space-y-1.5">
                <Label>Kategori (isteğe bağlı)</Label>
                <CategoryPicker market={query.marketplace} path={query.categoryPath} onChange={(p) => setQuery({ ...query, categoryPath: p })} disabled={loading} blocked={blocked} />
                <p className="text-[11px] text-muted-foreground">Arama seçilen kategori düğümüyle sınırlanır. Önbellekte olmayan bir alt kategoriyi açmak 1 sayfa isteğidir.</p>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-[auto_minmax(0,1fr)]">
              <div className="space-y-1.5">
                <Label>Liste</Label>
                <div className="flex rounded-md border p-0.5" role="radiogroup" aria-label="Liste">
                  {TREND_LISTS.map((l) => (
                    <button key={l.id} type="button" role="radio" aria-checked={query.list === l.id} title={l.hint} disabled={loading}
                      onClick={() => patch({ list: l.id as TrendList }, true)}
                      className={`whitespace-nowrap rounded px-3 py-1.5 text-sm transition ${query.list === l.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                      {l.label}
                    </button>
                  ))}
                </div>
                <p className="max-w-sm text-[11px] text-muted-foreground">{listMeta.hint}</p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>Kategori</Label>
                  <Button size="sm" variant="outline" className="h-7" onClick={() => start(query)} disabled={loading || blocked}>
                    {loading ? <Loader2 className="size-3.5 animate-spin" /> : <TrendingUp className="size-3.5" />} Listeyi getir
                  </Button>
                </div>
                <CategoryPicker market={query.marketplace} path={query.categoryPath} onChange={(p) => patch({ categoryPath: p }, true)} disabled={loading} blocked={blocked} />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
            {progress && <span className="inline-flex items-center gap-1 font-medium text-foreground"><Loader2 className="size-3.5 animate-spin" /> {progress}</span>}
            <span>{creditHint}</span>
            {hasScrapeDo && <span>Bu ay scrape.do: ~{(usageCredits + spent).toLocaleString("tr-TR")} kredi (tahmini).</span>}
            {view?.fetchedAt && (
              <span>Sonuç: {fmtDateTime(view.fetchedAt)}{view.cached ? " (önbellekten — kredi harcanmadı)" : view.via === "scrapedo" ? ` (scrape.do · ~${view.credits} kredi)` : " (doğrudan · ücretsiz)"}</span>
            )}
            {lastRun && (
              <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => start(lastRun, { refresh: true })} disabled={loading || blocked} title="Amazon'dan yeniden çek (en erken 15 dk sonra)">
                {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Yenile
              </Button>
            )}
          </div>
          {blocked && (
            <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <span>{market?.name} sunucu isteklerine robot doğrulaması döndürüyor. Bu ülke için <Link href="/affiliate/platforms" className="underline">Platformlar</Link> sayfasından scrape.do anahtarı ekleyin.</span>
            </p>
          )}
        </CardContent>
      </Card>

      {error && <Card><CardContent className="py-6 text-sm text-destructive">{error}</CardContent></Card>}
      {!!view?.warnings.length && (
        <div className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-sm">
          {view.warnings.map((w) => <p key={w} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" /> {w}</p>)}
        </div>
      )}

      {view && view.total === 0 && !loading && (
        <Card><CardContent className="space-y-2 py-8 text-center text-sm text-muted-foreground">
          <TrendingUp className="mx-auto size-7" />
          {view.mode === "search"
            ? <p>Amazon bu aramada sonuç döndürmedi. Kelimeyi genelleştirin ya da kategoriyi kaldırın.</p>
            : <p>Amazon bu kategoride şu an {lastRun?.list === "movers-and-shakers" ? "yükselen" : "listelenen"} ürün göstermiyor
              {lastRun?.list === "movers-and-shakers" ? " (Türkiye gibi küçük pazaryerlerinde sık olur)" : ""}.</p>}
          {view.mode === "list" && lastRun?.list !== "bestsellers" && <Button size="sm" variant="outline" onClick={() => patch({ list: "bestsellers" }, true)}>Çok Satanlar&apos;a bak</Button>}
        </CardContent></Card>
      )}

      {view && view.total > 0 && (
        <>
          {!!view.keywords.length && (
            <Card>
              <CardContent className="space-y-2 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold"><TrendingUp className="size-4" /> Bu sonuçlarda öne çıkanlar</div>
                <div className="flex flex-wrap gap-1.5">
                  {view.keywords.map((k) => (
                    <button key={k.term} type="button" onClick={() => setKw(kw === k.term ? null : k.term)} aria-pressed={kw === k.term}
                      className={`rounded-full border px-2.5 py-0.5 text-xs transition ${kw === k.term ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                      {k.term} <span className="tabular-nums opacity-70">{k.count}</span>
                    </button>
                  ))}
                  {kw && <button type="button" onClick={() => setKw(null)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><X className="size-3" /> Kelime süzgecini kaldır</button>}
                </div>
                <p className="text-[11px] text-muted-foreground">Ürün adlarında en az iki üründe geçen kelimeler. Tıklayınca tablo o kelimeye göre süzülür.</p>
              </CardContent>
            </Card>
          )}

          <p className="text-xs text-muted-foreground">
            {view.total.toLocaleString("tr-TR")} üründen <strong className="text-foreground">{view.rows.length.toLocaleString("tr-TR")}</strong> tanesi süzgeçlere uyuyor
            {f.activeCount ? ` (${f.activeCount} süzgeç etkin)` : ""}.
            {view.mode === "search" && view.hasMore && lastRun && lastRun.pages < SEARCH_MAX_PAGES && " Amazon'da daha fazla sonuç var — daha çok aday için sayfa sayısını artırın."}
          </p>

          <SelectionBar count={selIds.length} onClear={() => setGridKey((k) => k + 1)}>
            <Button size="sm" disabled={!hasTag} title={hasTag ? undefined : "Önce Platformlar'dan Amazon Ortaklık kimliğinizi kaydedin"}
              onClick={() => setAdding(selIds.map((id) => rowsById.get(id)).filter((r): r is DiscoverRow => !!r))}>
              <Plus className="size-4" /> Ürünlere ekle ({selIds.length})
            </Button>
          </SelectionBar>
          <DataGrid<DiscoverRow>
            columns={columns}
            fetcher={fetcher}
            getRowId={(r) => r.asin}
            enableSelection
            onSelectionChange={setSelIds}
            onSelectAllMatching={selectAllMatching}
            reloadKey={gridKey}
            defaultSort={[{ id: "rank", desc: false }]}
            defaultColumnVisibility={{ discount: false }}
            searchPlaceholder="Sonuçlarda ara (ad, marka, ASIN)…"
            filtersSlot={<TrendFilterFields draft={f.draft} set={f.set} mode={view.mode} list={lastRun?.list ?? ""} currency={view.currency} />}
            onApplyFilters={() => f.apply()}
            onClearFilters={f.clear}
            activeFilterCount={f.activeCount}
            toolbarExtra={({ resetPage }) => (
              <>
                {view.mode === "search" && (
                  <Button size="sm" variant={f.applied.excludeSponsored ? "default" : "outline"}
                    onClick={() => { const d = { ...f.applied, excludeSponsored: !f.applied.excludeSponsored }; f.setDraft(d); f.apply(d); resetPage(); }}>Sponsorluları gizle</Button>
                )}
                <Button size="sm" variant={f.applied.existing === "hide" ? "default" : "outline"} title="Ürünler'de zaten olanları gizle"
                  onClick={() => { const d = { ...f.applied, existing: f.applied.existing === "hide" ? "" : "hide" }; f.setDraft(d); f.apply(d); resetPage(); }}>Eklenmemişler</Button>
                {view.mode === "search" && (
                  <Button size="sm" variant={f.applied.anyBadge ? "default" : "outline"} title="Çok Satan ya da Amazon'un Seçimi rozeti olanlar"
                    onClick={() => { const d = { ...f.applied, anyBadge: !f.applied.anyBadge }; f.setDraft(d); f.apply(d); resetPage(); }}>Rozetliler</Button>
                )}
              </>
            )}
          />
          {!hasTag && <p className="text-xs text-amber-700">Ürün eklemek için önce <Link href="/affiliate/platforms" className="underline">Platformlar</Link> sayfasından Amazon Ortaklık kimliğinizi kaydedin.</p>}
        </>
      )}

      {adding && view && (
        <AddDialog market={view.marketplace} rows={adding} onClose={() => setAdding(null)}
          onDone={() => { setAdding(null); if (lastRun) void execute(lastRun, { cacheOnly: true }); }} />
      )}
      {saveOpen && (
        <SaveDialog defaultName={query.mode === "search" ? query.keyword : `${listMeta.label}${query.categoryPath.length ? ` · ${query.categoryPath[query.categoryPath.length - 1].name}` : ""}`}
          onClose={() => setSaveOpen(false)}
          onSave={async (name) => {
            const params: SavedTrendSearch = { query, filters: f.applied };
            const r = await saveAffiliateTrendSearchAction(name, params as unknown as Record<string, unknown>);
            if (!r.ok) { toast.error(r.error); return false; }
            const row = r.data as Saved;
            setSaved((x) => [...x.filter((y) => y.id !== row.id), row].sort((a, b) => a.name.localeCompare(b.name, "tr")));
            setSavedId(row.id);
            toast.success("Arama kaydedildi.");
            return true;
          }} />
      )}
    </div>
  );
}

function SaveDialog({ defaultName, onClose, onSave }: { defaultName: string; onClose: () => void; onSave: (name: string) => Promise<boolean> }) {
  const [name, setName] = React.useState(defaultName.slice(0, 80));
  const [busy, setBusy] = React.useState(false);
  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try { if (await onSave(name.trim())) onClose(); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="Aramayı kaydet">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Keşif yolu, ülke, kelime/kategori, sıralama, sayfa sayısı ve uygulanmış süzgeçler kaydedilir. Aynı ad varsa üzerine yazılır.</p>
        <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void submit(); } }} autoFocus />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button onClick={submit} disabled={busy || !name.trim()}>{busy && <Loader2 className="size-4 animate-spin" />} Kaydet</Button>
        </div>
      </div>
    </Modal>
  );
}

function AddDialog({ market, rows, onClose, onDone }: { market: string; rows: DiscoverRow[]; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false);
  const [res, setRes] = React.useState<Record<string, { ok: boolean; msg: string; id?: string }>>({});
  const stop = React.useRef(false);
  const run = async () => {
    setBusy(true); stop.current = false;
    for (const r of rows) {
      if (stop.current) break;
      if (res[r.asin]?.ok) continue;
      setRes((x) => ({ ...x, [r.asin]: { ok: false, msg: "Toplanıyor…" } }));
      try {
        const out = await importAffiliateLink(`https://www.${market}/dp/${r.asin}`);
        const d = out.ok ? out.data : undefined;
        setRes((x) => ({ ...x, [r.asin]: out.ok && d?.ok ? { ok: true, id: d.id, msg: d.created === false ? "Zaten vardı, güncellendi" : "Eklendi" } : { ok: false, msg: (out.ok ? d?.error : out.error) ?? "Eklenemedi" } }));
      } catch { setRes((x) => ({ ...x, [r.asin]: { ok: false, msg: "Bağlantı hatası" } })); }
    }
    setBusy(false);
  };
  const done = Object.values(res).filter((r) => r.ok).length;
  return (
    <Modal open onClose={busy ? () => {} : (done ? onDone : onClose)} title="Ürünlere ekle" className="max-w-2xl">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {rows.length} ürün sırayla toplanacak (başlık, görseller, özellikler, “Müşteriler diyor ki” özeti). Her ürün ayrı bir sayfa isteğidir;
          scrape.do kullanılan ülkelerde ürün başına kredi harcanır.
        </p>
        <ul className="max-h-[50vh] space-y-1 overflow-y-auto text-sm">
          {rows.map((r) => (
            <li key={r.asin} className="flex items-center gap-2 rounded border px-2 py-1">
              <span className="min-w-0 flex-1 truncate">{r.title ?? r.asin}</span>
              {res[r.asin] && (res[r.asin].ok && res[r.asin].id
                ? <Link href={`/affiliate/products/${res[r.asin].id}`} className="shrink-0 text-xs text-emerald-700 underline">{res[r.asin].msg}</Link>
                : <span className={`shrink-0 text-xs ${res[r.asin].ok ? "text-emerald-700" : res[r.asin].msg === "Toplanıyor…" ? "text-muted-foreground" : "text-destructive"}`}>{res[r.asin].msg}</span>)}
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <span className="text-xs tabular-nums text-muted-foreground">{done} / {rows.length} eklendi</span>
          <div className="flex gap-2">
            {busy
              ? <Button variant="outline" onClick={() => { stop.current = true; }}>Durdur</Button>
              : <Button variant="outline" onClick={done ? onDone : onClose}>{done ? "Kapat" : "Vazgeç"}</Button>}
            {!busy && done < rows.length && <Button onClick={run}><Plus className="size-4" /> {Object.keys(res).length ? "Kalanları dene" : "Eklemeye başla"}</Button>}
          </div>
        </div>
      </div>
    </Modal>
  );
}
